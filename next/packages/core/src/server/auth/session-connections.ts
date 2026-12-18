import type { Database, Db } from '../db/database';
import type { Logger } from '../platform/logger';
import type { AuthSession } from '../rpc/context';
import { deleteExpiredOtps } from './otp.service';
import { activeSessionIds, deleteExpiredSessions } from './session';

type Close = () => void;

interface SessionEntry {
  callbacks: Set<Close>;
  timer?: NodeJS.Timeout;
}

/** WebSockets and event streams can outlive the RPC that authenticated them. */
export class SessionConnections {
  private readonly connections = new Map<string, SessionEntry>();

  constructor(private readonly log: Logger) {}

  async attach(db: Db, session: AuthSession, close: Close): Promise<Close> {
    const { id, expiresAt } = session;
    const entry: SessionEntry = this.connections.get(id) ?? { callbacks: new Set() };
    entry.callbacks.add(close);
    this.connections.set(id, entry);

    const detach = () => {
      entry.callbacks.delete(close);
      if (!entry.callbacks.size && this.connections.get(id) === entry) {
        clearTimeout(entry.timer);
        this.connections.delete(id);
      }
    };
    if (expiresAt.getTime() <= Date.now()) {
      this.revoke(id);
      return detach;
    }
    if (!entry.timer) {
      this.scheduleExpiry(id, expiresAt.getTime(), entry);
    }
    try {
      // A deletion between authentication and registering the callback must not go unnoticed.
      await this.revalidate(db, [id]);
      return detach;
    } catch (error) {
      detach();
      throw error;
    }
  }

  private scheduleExpiry(id: string, expiresAt: number, entry: SessionEntry) {
    // The default 30 days exceeds Node's maximum timeout.
    const delay = Math.min(expiresAt - Date.now(), 2 ** 31 - 1);
    entry.timer = setTimeout(() => {
      if (Date.now() >= expiresAt) {
        this.revoke(id);
      } else {
        this.scheduleExpiry(id, expiresAt, entry);
      }
    }, delay);
    entry.timer.unref();
  }

  revoke(id: string) {
    const entry = this.connections.get(id);
    if (!entry) return;
    this.connections.delete(id);
    clearTimeout(entry.timer);
    // A close callback may detach other streams. Attempt every callback registered at revocation.
    const callbacks = [...entry.callbacks];
    entry.callbacks.clear();
    for (const close of callbacks) {
      try {
        close();
      } catch (err) {
        this.log.error({ err }, 'Failed to close a revoked session connection');
      }
    }
  }

  revokeMany(ids: readonly string[]) {
    for (const id of ids) {
      this.revoke(id);
    }
  }

  closeAll() {
    this.revokeMany([...this.connections.keys()]);
  }

  async revalidate(db: Db, ids = [...this.connections.keys()]) {
    for (let i = 0; i < ids.length; i += 1000) {
      const batch = ids.slice(i, i + 1000);
      const active = await activeSessionIds(db, batch);
      for (const id of batch) {
        if (!active.has(id)) {
          this.revoke(id);
        }
      }
    }
  }
}

/** DELETE notifications are transactional. Check again on reconnect and periodically during listener outages. */
export async function watchSessions(
  database: Database,
  connections: SessionConnections,
  log: Logger
) {
  const revalidate = () => {
    void connections.revalidate(database.db).catch((err) => {
      log.error({ err }, 'Session validation failed, closing authenticated connections');
      connections.closeAll();
    });
  };
  const unlisten = await database.listen(
    'lyvely_session_revoked',
    (id) => connections.revoke(id),
    revalidate
  );
  const check = setInterval(revalidate, 60_000).unref();
  const cleanupExpiredAuthData = () => {
    void deleteExpiredSessions(database.db).catch((err) =>
      log.error({ err }, 'Session cleanup failed')
    );
    void deleteExpiredOtps(database.db).catch((err) => log.error({ err }, 'OTP cleanup failed'));
  };
  cleanupExpiredAuthData();
  const sweep = setInterval(cleanupExpiredAuthData, 60 * 60_000).unref();
  return async () => {
    clearInterval(check);
    clearInterval(sweep);
    await unlisten();
  };
}

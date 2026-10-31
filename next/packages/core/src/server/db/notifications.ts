import pg from 'pg';

export interface DatabaseNotifications {
  /** Resolves once LISTEN is active. Reconnection requires subscribers to reload their state. */
  listen(channel: string, onPayload: (payload: string) => void, onReconnect: () => void): Promise<() => Promise<void>>;
}

/** Each listener owns a session; it must never use a pooled transaction connection. */
export async function listenPostgres(
  url: string,
  channel: string,
  onPayload: (payload: string) => void,
  onReconnect: () => void
): Promise<() => Promise<void>> {
  if (!/^[a-z_][a-z0-9_]*$/.test(channel)) throw new Error('Invalid notification channel');
  let stopped = false;
  let client: pg.Client | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: Promise<void> | undefined;

  async function connect(reconnecting: boolean): Promise<void> {
    const next = new pg.Client({ connectionString: url, connectionTimeoutMillis: 5_000 });
    client = next;
    let disconnected = false;
    function retry() {
      if (disconnected || stopped) return;
      disconnected = true;
      void next.end().catch(() => undefined);
      timer = setTimeout(() => {
        pending = connect(true).catch(() => undefined);
      }, 1_000);
    }
    next.on('error', retry);
    next.on('end', retry);
    next.on('notification', (message) => {
      if (!stopped && message.channel === channel && message.payload) onPayload(message.payload);
    });
    try {
      await next.connect();
      if (stopped) {
        await next.end();
        return;
      }
      await next.query(`LISTEN "${channel}"`);
      if (reconnecting && !stopped) onReconnect();
    } catch (error) {
      if (reconnecting) retry();
      else {
        disconnected = true;
        if (timer) clearTimeout(timer);
        await next.end().catch(() => undefined);
      }
      throw error;
    }
  }

  await connect(false);
  return async () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    await client?.end().catch(() => undefined);
    await pending;
  };
}

import pg from 'pg';

export interface DatabaseNotifications {
  /** Resolves once LISTEN is active. Reconnection requires subscribers to reload their state. */
  listen(
    channel: string | readonly string[],
    onPayload: (payload: string) => void,
    onReconnect: () => void
  ): Promise<() => Promise<void>>;
}

/** Each listener owns a session; it must never use a pooled transaction connection. */
export async function listenPostgres(
  url: string,
  channel: string | readonly string[],
  onPayload: (payload: string) => void,
  onReconnect: () => void
): Promise<() => Promise<void>> {
  const channels = typeof channel === 'string' ? [channel] : [...new Set(channel)];
  if (!channels.length || channels.some((name) => !/^[a-z_][a-z0-9_]*$/.test(name))) {
    throw new Error('Invalid notification channel');
  }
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
      if (!stopped && channels.includes(message.channel) && message.payload) {
        onPayload(message.payload);
      }
    });
    try {
      await next.connect();
      if (stopped) {
        await next.end();
        return;
      }
      for (const name of channels) {
        await next.query(`LISTEN "${name}"`);
      }
      if (reconnecting && !stopped) {
        onReconnect();
      }
    } catch (error) {
      if (reconnecting) {
        retry();
      } else {
        disconnected = true;
        if (timer) {
          clearTimeout(timer);
        }
        await next.end().catch(() => undefined);
      }
      throw error;
    }
  }

  await connect(false);
  return async () => {
    stopped = true;
    if (timer) {
      clearTimeout(timer);
    }
    await client?.end().catch(() => undefined);
    await pending;
  };
}

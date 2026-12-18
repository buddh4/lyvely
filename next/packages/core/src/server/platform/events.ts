import type { Logger } from './logger';

/** A typed server-side event. Define it once and import it wherever it is emitted or handled. */
export interface EventDefinition<TPayload> {
  id: string;
  /** Carries the payload type only. */
  readonly payload?: TPayload;
}

export function defineEvent<TPayload>(id: string): EventDefinition<TPayload> {
  return { id };
}

type Handler<TPayload> = (payload: TPayload) => void | Promise<void>;

/** Lets modules react to each other without depending on each other's services. */
export class EventBus {
  private readonly handlers = new Map<string, Handler<any>[]>();

  constructor(private readonly log: Logger) {}

  on<TPayload>(event: EventDefinition<TPayload>, handler: Handler<TPayload>): () => void {
    const handlers = this.handlers.get(event.id) ?? [];
    handlers.push(handler);
    this.handlers.set(event.id, handlers);
    return () => handlers.splice(handlers.indexOf(handler), 1);
  }

  /**
   * Runs all handlers, for reactions after a change was committed. A failing handler is logged and does not affect the
   * others or the emitter.
   */
  async emit<TPayload>(event: EventDefinition<TPayload>, payload: TPayload): Promise<void> {
    const handlers = this.handlers.get(event.id) ?? [];
    const results = await Promise.allSettled(handlers.map((handler) => handler(payload)));
    for (const result of results) {
      if (result.status === 'rejected') {
        this.log.error({ err: result.reason }, `Handler of "${event.id}" failed`);
      }
    }
  }

  /**
   * Runs all handlers one after another inside the emitter's transaction, for work that must succeed or fail together
   * with the change, such as removing references to deleted rows. The payload carries the transaction, and the first
   * failing handler aborts the remaining ones and fails the emitter, which rolls the transaction back.
   */
  async emitInTransaction<TPayload>(event: EventDefinition<TPayload>, payload: TPayload): Promise<void> {
    for (const handler of [...(this.handlers.get(event.id) ?? [])]) {
      await handler(payload);
    }
  }
}

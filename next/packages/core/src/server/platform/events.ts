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

export interface EmitOptions {
  /** Run handlers one after another instead of concurrently. Defaults to `false`. */
  sequential?: boolean;
  /** Propagate the first handler error instead of logging and swallowing errors. Defaults to `false`. */
  throwOnError?: boolean;
}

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
   * Runs all registered handlers for an event.
   *
   * By default handlers run concurrently and failures are logged without affecting other handlers or the emitter
   * (suitable for post-commit reactions). Pass `{ sequential: true, throwOnError: true }` when handlers must run in
   * order and fail fast, e.g. inside a database transaction where a failing handler should roll the transaction back.
   */
  async emit<TPayload>(
    event: EventDefinition<TPayload>,
    payload: TPayload,
    options: EmitOptions = {}
  ): Promise<void> {
    if (options.sequential) {
      await this.emitSequential(event, payload, options);
    } else {
      await this.emitConcurrent(event, payload, options);
    }
  }

  private async emitSequential<TPayload>(
    event: EventDefinition<TPayload>,
    payload: TPayload,
    options: EmitOptions
  ): Promise<void> {
    const handlers = [...(this.handlers.get(event.id) ?? [])];
    for (const handler of handlers) {
      try {
        await handler(payload);
      } catch (err) {
        if (options.throwOnError) throw err;
        this.log.error({ err }, `Handler of "${event.id}" failed`);
      }
    }
  }

  private async emitConcurrent<TPayload>(
    event: EventDefinition<TPayload>,
    payload: TPayload,
    options: EmitOptions
  ): Promise<void> {
    const handlers = [...(this.handlers.get(event.id) ?? [])];
    if (options.throwOnError) {
      await Promise.all(handlers.map(async (handler) => handler(payload)));
      return;
    }

    const results = await Promise.allSettled(handlers.map(async (handler) => handler(payload)));
    for (const result of results) {
      if (result.status === 'rejected') {
        this.log.error({ err: result.reason }, `Handler of "${event.id}" failed`);
      }
    }
  }
}

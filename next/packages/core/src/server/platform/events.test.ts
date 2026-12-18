import { describe, expect, it, vi } from 'vitest';
import { defineEvent, EventBus } from './events';
import type { Logger } from './logger';

const TestEvent = defineEvent<{ value: string }>('test.event');

function createLogger() {
  const error = vi.fn();
  return { logger: { error } as unknown as Logger, error };
}

describe('EventBus', () => {
  it('runs handlers concurrently and logs errors by default', async () => {
    const { logger, error } = createLogger();
    const bus = new EventBus(logger);
    const seen: string[] = [];

    bus.on(TestEvent, async ({ value }) => {
      seen.push(`first:${value}`);
      throw new Error('boom');
    });
    bus.on(TestEvent, async ({ value }) => {
      seen.push(`second:${value}`);
    });

    await bus.emit(TestEvent, { value: 'a' });

    expect(seen).toEqual(['first:a', 'second:a']);
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('catches synchronous throws when throwOnError is false', async () => {
    const { logger, error } = createLogger();
    const bus = new EventBus(logger);
    const ran = vi.fn();

    bus.on(TestEvent, () => {
      throw new Error('sync boom');
    });
    bus.on(TestEvent, ran);

    await bus.emit(TestEvent, { value: 'a' });

    expect(ran).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('propagates errors concurrently when throwOnError is true', async () => {
    const { logger, error } = createLogger();
    const bus = new EventBus(logger);

    bus.on(TestEvent, async () => {
      throw new Error('fail');
    });

    await expect(bus.emit(TestEvent, { value: 'a' }, { throwOnError: true })).rejects.toThrow(
      'fail'
    );
    expect(error).not.toHaveBeenCalled();
  });

  it('runs handlers sequentially and stops on first error when sequential + throwOnError', async () => {
    const { logger } = createLogger();
    const bus = new EventBus(logger);
    const order: string[] = [];

    bus.on(TestEvent, async () => {
      order.push('first:start');
      await new Promise((resolve) => setTimeout(resolve, 10));
      order.push('first:end');
    });
    bus.on(TestEvent, async () => {
      order.push('second:start');
      throw new Error('stop');
    });
    bus.on(TestEvent, async () => {
      order.push('third');
    });

    await expect(
      bus.emit(TestEvent, { value: 'a' }, { sequential: true, throwOnError: true })
    ).rejects.toThrow('stop');

    expect(order).toEqual(['first:start', 'first:end', 'second:start']);
  });

  it('runs handlers sequentially and continues after logging errors when sequential only', async () => {
    const { logger, error } = createLogger();
    const bus = new EventBus(logger);
    const order: string[] = [];

    bus.on(TestEvent, async () => {
      order.push('first:start');
      await new Promise((resolve) => setTimeout(resolve, 10));
      order.push('first:end');
      throw new Error('non-fatal');
    });
    bus.on(TestEvent, async () => {
      order.push('second');
    });

    await bus.emit(TestEvent, { value: 'a' }, { sequential: true });

    expect(order).toEqual(['first:start', 'first:end', 'second']);
    expect(error).toHaveBeenCalledTimes(1);
  });
});

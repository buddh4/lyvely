import { EventEmitter } from 'node:events';
import pg from 'pg';
import { afterEach, expect, it, vi } from 'vitest';
import { listenPostgres } from './notifications';

class TestClient extends EventEmitter {
  static instances: TestClient[] = [];
  connect = vi.fn(async () => undefined);
  query = vi.fn(async (_query: string) => undefined);
  end = vi.fn(async () => {
    this.emit('end');
  });
  constructor() {
    super();
    TestClient.instances.push(this);
  }
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  TestClient.instances = [];
});

it('reestablishes LISTEN before requesting resync, and cancels retries when stopped', async () => {
  vi.useFakeTimers();
  vi.spyOn(pg, 'Client').mockImplementation(function () {
    return new TestClient() as unknown as pg.Client;
  });
  const payload = vi.fn();
  const reconnected = vi.fn();
  const stop = await listenPostgres('postgres://test', 'lyvely_content', payload, reconnected);
  const first = TestClient.instances[0]!;
  expect(first.query).toHaveBeenCalledWith('LISTEN "lyvely_content"');
  expect(reconnected).not.toHaveBeenCalled();
  first.emit('notification', { channel: 'other', payload: 'ignored' });
  first.emit('notification', { channel: 'lyvely_content', payload: 'change' });
  expect(payload).toHaveBeenCalledExactlyOnceWith('change');

  first.emit('error', new Error('connection lost'));
  await vi.advanceTimersByTimeAsync(1_000);
  const second = TestClient.instances[1]!;
  expect(second.query).toHaveBeenCalledWith('LISTEN "lyvely_content"');
  expect(reconnected).toHaveBeenCalledTimes(1);
  expect(second.query.mock.invocationCallOrder[0]).toBeLessThan(
    reconnected.mock.invocationCallOrder[0]!
  );

  second.emit('error', new Error('connection lost again'));
  await stop();
  await vi.advanceTimersByTimeAsync(5_000);
  expect(TestClient.instances).toHaveLength(2);
});

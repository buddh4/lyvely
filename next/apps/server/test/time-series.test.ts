import { CalendarInterval } from '@lyvely/dates';
import { UserStrategy } from '@lyvely/core/shared';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { signUp, startTestServer } from './helpers';

let server: Awaited<ReturnType<typeof startTestServer>>;
beforeAll(async () => {
  server = await startTestServer();
});
afterAll(async () => {
  await server?.app.stop();
});

it('records habit values per period and scores them', async () => {
  const alice = await signUp(server.baseUrl, 'habits-alice');
  const wid = alice.workspace.id;
  const habit = await alice.rpc.habits.create({
    wid,
    data: { title: 'Push-ups', score: 2, inputType: 'spinner', max: 5 },
  });
  expect(habit.config).toMatchObject({
    valueType: 'number',
    inputType: 'spinner',
    max: 5,
    score: 2,
  });

  const dataPoint = await alice.rpc.habits.updateDataPoint({
    wid,
    cid: habit.id,
    date: '2026-11-14',
    value: 9,
  });
  expect(dataPoint).toMatchObject({ tid: 'Y:2026;Q:4;M:11;D:14', value: 5, uid: null });
  expect((await alice.rpc.workspaces.get({ wid })).score).toBe(10);

  await alice.rpc.habits.updateDataPoint({ wid, cid: habit.id, date: '2026-11-14', value: 2 });
  expect((await alice.rpc.workspaces.get({ wid })).score).toBe(4);

  const listed = await alice.rpc.habits.dataPoints({ wid, date: '2026-11-14' });
  expect(listed.map((d) => d.value)).toEqual([2]);
  expect(await alice.rpc.habits.dataPoints({ wid, date: '2026-11-15' })).toEqual([]);
  await expect(
    alice.rpc.habits.updateDataPoint({ wid, cid: habit.id, date: '2026-11-14', value: 'x' })
  ).rejects.toMatchObject({
    code: 'BAD_REQUEST',
  });
});

it('tracks time of timer habits', async () => {
  const alice = await signUp(server.baseUrl, 'habits-timer-alice');
  const wid = alice.workspace.id;
  const habit = await alice.rpc.habits.create({
    wid,
    data: { title: 'Read', valueType: 'timer', interval: CalendarInterval.Weekly, max: 3_600_000 },
  });
  expect(habit.config.inputType).toBe('timer');

  const started = await alice.rpc.habits.startTimer({ wid, cid: habit.id, date: '2026-11-14' });
  expect(started.value).toMatchObject({ timer: { spans: [{ from: expect.any(Number) }] } });
  const stopped = await alice.rpc.habits.stopTimer({ wid, cid: habit.id, date: '2026-11-14' });
  expect(
    (stopped.value as { timer: { spans: { to?: number }[] } }).timer.spans[0]?.to
  ).toBeDefined();

  const set = await alice.rpc.habits.updateDataPoint({
    wid,
    cid: habit.id,
    date: '2026-11-14',
    value: { ms: 7_200_000 },
  });
  expect(set.value).toMatchObject({ ms: 3_600_000 });
});

it('keeps per-user journal values to each member', async () => {
  const alice = await signUp(server.baseUrl, 'journals-alice');
  const bob = await signUp(server.baseUrl, 'journals-bob');
  const wid = alice.workspace.id;
  await alice.rpc.workspaces.setMember({ wid, email: 'journals-bob@lyvely.test', role: 'member' });
  const journal = await alice.rpc.journals.create({
    wid,
    data: {
      title: 'Mood',
      valueType: 'selection',
      inputType: 'radio',
      options: ['good', 'bad'],
      userStrategy: UserStrategy.PerUser,
    },
  });

  await bob.rpc.journals.updateDataPoint({
    wid,
    cid: journal.id,
    date: '2026-11-14',
    value: { selection: ['good'] },
  });
  expect(await bob.rpc.journals.dataPoints({ wid, date: '2026-11-14' })).toMatchObject([
    { value: { selection: ['good'] } },
  ]);
  expect(await alice.rpc.journals.dataPoints({ wid, date: '2026-11-14' })).toEqual([]);
  await expect(
    bob.rpc.journals.updateDataPoint({
      wid,
      cid: journal.id,
      date: '2026-11-14',
      value: { selection: ['good', 'bad'] },
    })
  ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
});

it('only lets authors and managers record shared values', async () => {
  const alice = await signUp(server.baseUrl, 'journals-shared-alice');
  const bob = await signUp(server.baseUrl, 'journals-shared-bob');
  const wid = alice.workspace.id;
  await alice.rpc.workspaces.setMember({
    wid,
    email: 'journals-shared-bob@lyvely.test',
    role: 'member',
  });
  const journal = await alice.rpc.journals.create({
    wid,
    data: { title: 'Notes', valueType: 'text' },
  });
  await expect(
    bob.rpc.journals.updateDataPoint({ wid, cid: journal.id, date: '2026-11-14', value: 'hi' })
  ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  const dataPoint = await alice.rpc.journals.updateDataPoint({
    wid,
    cid: journal.id,
    date: '2026-11-14',
    value: ' hi ',
  });
  expect(dataPoint.value).toBe('hi');
  expect(await bob.rpc.journals.dataPoints({ wid, date: '2026-11-14' })).toHaveLength(1);
});

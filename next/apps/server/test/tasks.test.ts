import { CalendarInterval } from '@lyvely/dates';
import { scoreEntries, tableEvent } from '@lyvely/core/server';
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

it('closes shared tasks for the period of their interval and keeps the score', async () => {
  const alice = await signUp(server.baseUrl, 'tasks-alice');
  const wid = alice.workspace.id;
  const task = await alice.rpc.tasks.create({
    wid,
    data: { title: 'Run', score: 3, interval: CalendarInterval.Monthly },
  });

  const done = await alice.rpc.tasks.setDone({ wid, cid: task.id, date: '2026-11-08' });
  expect(done).toEqual({ done: 'Y:2026;Q:4;M:11', score: 3 });
  const [planned] = await alice.rpc.tasks.plan({ wid });
  expect(planned?.state.done?.tid).toBe('Y:2026;Q:4;M:11');

  expect(await alice.rpc.tasks.setUndone({ wid, cid: task.id, date: '2026-11-08' })).toEqual({
    done: null,
    score: 0,
  });
  expect((await alice.rpc.workspaces.get({ wid })).score).toBe(0);
});

it('keeps per-user done state and timers per member', async () => {
  const alice = await signUp(server.baseUrl, 'tasks-peruser-alice');
  const bob = await signUp(server.baseUrl, 'tasks-peruser-bob');
  const wid = alice.workspace.id;
  await alice.rpc.workspaces.setMember({
    wid,
    email: 'tasks-peruser-bob@lyvely.test',
    role: 'member',
  });
  const task = await alice.rpc.tasks.create({
    wid,
    data: { title: 'Read', userStrategy: UserStrategy.PerUser },
  });

  await bob.rpc.tasks.startTimer({ wid, cid: task.id });
  await bob.rpc.tasks.setDone({ wid, cid: task.id, date: '2026-11-08' });
  const [bobState] = await bob.rpc.tasks.userStates({ wid });
  expect(bobState).toMatchObject({ cid: task.id, done: 'Y:2026;Q:4;M:11;D:08' });
  expect(bobState?.timer.spans.at(-1)?.to).toBeDefined();
  expect(await alice.rpc.tasks.userStates({ wid })).toEqual([]);

  const timer = await alice.rpc.tasks.updateTimer({ wid, cid: task.id, value: 60_000 });
  expect(timer.spans).toHaveLength(1);
});

it('only lets authors and managers close shared tasks', async () => {
  const alice = await signUp(server.baseUrl, 'tasks-shared-alice');
  const bob = await signUp(server.baseUrl, 'tasks-shared-bob');
  const wid = alice.workspace.id;
  await alice.rpc.workspaces.setMember({
    wid,
    email: 'tasks-shared-bob@lyvely.test',
    role: 'member',
  });
  const task = await alice.rpc.tasks.create({ wid, data: { title: 'Shared' } });
  await expect(
    bob.rpc.tasks.setDone({ wid, cid: task.id, date: '2026-11-08' })
  ).rejects.toMatchObject({ code: 'FORBIDDEN' });
});

it('relates tasks to milestones with the viewer progress', async () => {
  const alice = await signUp(server.baseUrl, 'tasks-milestone-alice');
  const wid = alice.workspace.id;
  const milestone = await alice.rpc.milestones.create({ wid, data: { title: 'Goal' } });
  const a = await alice.rpc.tasks.create({ wid, data: { title: 'A' } });
  const b = await alice.rpc.tasks.create({ wid, data: { title: 'B' } });
  await alice.rpc.milestones.setMilestone({ wid, cid: a.id, mid: milestone.id });
  await alice.rpc.milestones.setMilestone({ wid, cid: b.id, mid: milestone.id });
  await alice.rpc.tasks.setDone({ wid, cid: a.id, date: '2026-11-08' });

  const relations = await alice.rpc.milestones.relations({ wid, date: '2026-11-08' });
  expect(relations.map((r) => [r.title, r.progress])).toEqual([
    ['A', 1],
    ['B', 0],
  ]);
  expect(await alice.rpc.milestones.milestoneOf({ wid, cid: a.id })).toEqual({ mid: milestone.id });

  await alice.rpc.milestones.setMilestone({ wid, cid: b.id, mid: null });
  expect(await alice.rpc.milestones.relations({ wid, date: '2026-11-08' })).toHaveLength(1);
  await expect(
    alice.rpc.milestones.setMilestone({ wid, cid: milestone.id, mid: milestone.id })
  ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
});

it('rolls back task completion when a score listener fails so retrying awards points', async () => {
  const alice = await signUp(server.baseUrl, 'tasks-rollback-alice');
  const wid = alice.workspace.id;
  const shared = await alice.rpc.tasks.create({
    wid,
    data: { title: 'Shared', score: 3, interval: CalendarInterval.Monthly },
  });
  const perUser = await alice.rpc.tasks.create({
    wid,
    data: {
      title: 'PerUser',
      score: 4,
      interval: CalendarInterval.Monthly,
      userStrategy: UserStrategy.PerUser,
    },
  });

  const off = server.app.platform.events.on(tableEvent(scoreEntries, 'created'), () => {
    throw new Error('score listener failed');
  });
  try {
    await expect(
      alice.rpc.tasks.setDone({ wid, cid: shared.id, date: '2026-11-08' })
    ).rejects.toBeDefined();
    await expect(
      alice.rpc.tasks.setDone({ wid, cid: perUser.id, date: '2026-11-08' })
    ).rejects.toBeDefined();
  } finally {
    off();
  }

  const planned = await alice.rpc.tasks.plan({ wid });
  expect(planned.find((t) => t.id === shared.id)?.state.done).toBeFalsy();
  expect(await alice.rpc.tasks.userStates({ wid })).toEqual([]);

  // Retrying after the failure succeeds and awards the full score.
  expect(await alice.rpc.tasks.setDone({ wid, cid: shared.id, date: '2026-11-08' })).toEqual({
    done: 'Y:2026;Q:4;M:11',
    score: 3,
  });
  expect(await alice.rpc.tasks.setDone({ wid, cid: perUser.id, date: '2026-11-08' })).toEqual({
    done: 'Y:2026;Q:4;M:11',
    score: 7,
  });
});

it('awards points only once for simultaneous completions of shared and per-user tasks', async () => {
  const alice = await signUp(server.baseUrl, 'tasks-concurrent-alice');
  const wid = alice.workspace.id;
  const shared = await alice.rpc.tasks.create({
    wid,
    data: { title: 'SharedOnce', score: 3, interval: CalendarInterval.Monthly },
  });
  const perUser = await alice.rpc.tasks.create({
    wid,
    data: {
      title: 'PerUserOnce',
      score: 4,
      interval: CalendarInterval.Monthly,
      userStrategy: UserStrategy.PerUser,
    },
  });

  const [s1, s2] = await Promise.all([
    alice.rpc.tasks.setDone({ wid, cid: shared.id, date: '2026-11-08' }),
    alice.rpc.tasks.setDone({ wid, cid: shared.id, date: '2026-11-08' }),
  ]);
  expect(s1.score).toBe(3);
  expect(s2.score).toBe(3);
  expect((await alice.rpc.workspaces.get({ wid })).score).toBe(3);

  const [p1, p2] = await Promise.all([
    alice.rpc.tasks.setDone({ wid, cid: perUser.id, date: '2026-11-08' }),
    alice.rpc.tasks.setDone({ wid, cid: perUser.id, date: '2026-11-08' }),
  ]);
  expect(p1.score).toBe(7);
  expect(p2.score).toBe(7);
  expect((await alice.rpc.workspaces.get({ wid })).score).toBe(7);
});

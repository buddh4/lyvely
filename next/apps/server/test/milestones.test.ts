import { CalendarInterval } from '@lyvely/dates';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { signUp, startTestServer } from './helpers';

let server: Awaited<ReturnType<typeof startTestServer>>;
beforeAll(async () => {
  server = await startTestServer();
});
afterAll(async () => {
  await server?.app.stop();
});

it('creates milestones in intervals and lists them in their order', async () => {
  const alice = await signUp(server.baseUrl, 'milestones-alice');
  const wid = alice.workspace.id;
  const ms = alice.rpc.milestones;
  const a = await ms.create({ wid, data: { title: 'A', interval: CalendarInterval.Weekly } });
  const b = await ms.create({ wid, data: { title: 'B', interval: CalendarInterval.Weekly } });
  const c = await ms.create({ wid, data: { title: 'C' } });
  expect(c.config).toEqual({ interval: CalendarInterval.Unscheduled });

  // Moves B to the top of the weekly interval, then C behind B.
  await ms.sort({ wid, cid: b.id, interval: CalendarInterval.Weekly });
  const result = await ms.sort({
    wid,
    cid: c.id,
    interval: CalendarInterval.Unscheduled,
    attachToId: b.id,
  });
  expect(result.map((r) => r.id)).toEqual([b.id, c.id, a.id]);

  const plan = await ms.plan({ wid });
  const weekly = plan.filter((m) => m.config.interval === CalendarInterval.Weekly);
  expect(weekly.map((m) => [m.content.title, m.meta.sortOrder])).toEqual([
    ['B', 0],
    ['C', 1],
    ['A', 2],
  ]);
});

it('only lets authors and managers sort milestones', async () => {
  const alice = await signUp(server.baseUrl, 'milestones-sort-alice');
  const bob = await signUp(server.baseUrl, 'milestones-sort-bob');
  const wid = alice.workspace.id;
  await alice.rpc.workspaces.setMember({
    wid,
    email: 'milestones-sort-bob@lyvely.test',
    role: 'member',
  });
  const milestone = await alice.rpc.milestones.create({
    wid,
    data: { title: 'Mine', interval: CalendarInterval.Daily },
  });
  await expect(
    bob.rpc.milestones.sort({ wid, cid: milestone.id, interval: CalendarInterval.Monthly })
  ).rejects.toMatchObject({
    code: 'FORBIDDEN',
  });
  expect(await bob.rpc.milestones.plan({ wid })).toHaveLength(1);
});

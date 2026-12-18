import { afterAll, beforeAll, expect, it } from 'vitest';
import { signUp, startTestServer } from './helpers';

let server: Awaited<ReturnType<typeof startTestServer>>;
beforeAll(async () => {
  server = await startTestServer();
});
afterAll(async () => {
  await server?.app.stop();
});

it('charts the workspace score per day and per member', async () => {
  const alice = await signUp(server.baseUrl, 'analytics-alice');
  const wid = alice.workspace.id;
  const habit = await alice.rpc.habits.create({
    wid,
    data: { title: 'Run', inputType: 'spinner', max: 10, score: 1 },
  });
  await alice.rpc.habits.updateDataPoint({ wid, cid: habit.id, date: '2026-11-13', value: 3 });
  await alice.rpc.habits.updateDataPoint({ wid, cid: habit.id, date: '2026-11-14', value: 5 });

  const chart = await alice.rpc.analytics.create({
    wid,
    data: {
      title: 'Progress',
      series: [
        { id: 's1', type: 'workspace-score', name: 'Score' },
        { id: 's2', type: 'user-score', name: 'Members', chartType: 'bar' },
        { id: 's3', type: 'habit-value', name: 'Run', cid: habit.id },
        { id: 's4', type: 'unknown', name: 'Broken' },
      ],
    },
  });

  const data = await alice.rpc.analytics.data({
    wid,
    cid: chart.id,
    date: '2026-11-14',
    range: '7D',
  });
  expect(data.buckets).toHaveLength(7);
  expect(data.buckets.at(-1)).toBe('2026-11-14');
  const bySid = Object.fromEntries(data.series.map((s) => [s.sid, s]));
  expect(bySid.s1?.values).toEqual({ '2026-11-13': 3, '2026-11-14': 5 });
  expect(bySid.s2).toMatchObject({
    name: 'analytics-alice',
    chartType: 'bar',
    values: { '2026-11-13': 3, '2026-11-14': 5 },
  });
  expect(bySid.s3?.values).toEqual({ '2026-11-13': 3, '2026-11-14': 5 });
  expect(bySid.s4?.error).toBe('unknown_series');

  const monthly = await alice.rpc.analytics.seriesData({
    wid,
    date: '2026-11-14',
    range: '6M',
    series: { id: 'x', type: 'workspace-score', name: 'Score' },
  });
  expect(monthly.buckets.at(-1)).toBe('2026-11');
  expect(monthly.series[0]?.values).toEqual({ '2026-11': 8 });
});

it('does not chart content the viewer may not see', async () => {
  const alice = await signUp(server.baseUrl, 'analytics-hidden-alice');
  const bob = await signUp(server.baseUrl, 'analytics-hidden-bob');
  const habit = await alice.rpc.habits.create({
    wid: alice.workspace.id,
    data: { title: 'Secret' },
  });
  const data = await bob.rpc.analytics.seriesData({
    wid: bob.workspace.id,
    date: '2026-11-14',
    series: { id: 'x', type: 'habit-value', name: 'Secret', cid: habit.id },
  });
  expect(data.series[0]?.error).toBe('load_failed');
});

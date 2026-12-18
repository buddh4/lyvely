import { afterAll, beforeAll, expect, it } from 'vitest';
import { createClient, signUp, startTestServer } from './helpers';

let server: Awaited<ReturnType<typeof startTestServer>>;
beforeAll(async () => {
  server = await startTestServer();
});
afterAll(async () => {
  await server?.app.stop();
});

it('keeps the language and timezone given at registration', async () => {
  const { rpc } = createClient(server.baseUrl);
  await rpc.auth.register({
    email: 'account-reg@lyvely.test',
    password: 'correct-horse-battery',
    displayName: 'Reg',
    locale: 'DE',
    timezone: 'Europe/Berlin',
  });
  expect(await rpc.account.get()).toMatchObject({
    locale: 'de',
    timezone: 'Europe/Berlin',
    settings: {},
  });
});

it('changes account settings and merges calendar preferences', async () => {
  const alice = await signUp(server.baseUrl, 'account-alice');
  expect(await alice.rpc.account.get()).toMatchObject({ locale: null, timezone: null });

  await alice.rpc.account.update({
    locale: 'en-us',
    timezone: 'America/New_York',
    calendar: { weekStart: 1 },
  });
  const account = await alice.rpc.account.update({ calendar: { yearStart: 4 } });
  expect(account).toMatchObject({
    locale: 'en-us',
    timezone: 'America/New_York',
    settings: { calendar: { weekStart: 1, yearStart: 4 } },
  });

  await expect(alice.rpc.account.update({ timezone: 'Mars/Olympus' })).rejects.toMatchObject({
    code: 'BAD_REQUEST',
  });
  await expect(alice.rpc.account.update({ calendar: { weekStart: 7 } })).rejects.toMatchObject({
    code: 'BAD_REQUEST',
  });
});

it('lets workspace admins set calendar preferences of the workspace', async () => {
  const alice = await signUp(server.baseUrl, 'calendar-alice');
  const bob = await signUp(server.baseUrl, 'calendar-bob');
  const wid = alice.workspace.id;
  await alice.rpc.workspaces.setMember({ wid, email: 'calendar-bob@lyvely.test', role: 'member' });

  await alice.rpc.workspaces.setCalendarPreferences({ wid, weekStart: 1 });
  await alice.rpc.workspaces.setCalendarPreferences({ wid, yearStart: 0 });
  expect(await bob.rpc.workspaces.get({ wid })).toMatchObject({
    calendar: { weekStart: 1, yearStart: 0 },
  });
  await expect(
    bob.rpc.workspaces.setCalendarPreferences({ wid, weekStart: 0 })
  ).rejects.toMatchObject({ code: 'FORBIDDEN' });
});

import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { signUp, startTestServer } from './helpers';

let server: Awaited<ReturnType<typeof startTestServer>>;
beforeAll(async () => {
  server = await startTestServer();
});
afterAll(async () => {
  await server?.app.stop();
});

it('notifies authors about replies of others, not about their own', async () => {
  const alice = await signUp(server.baseUrl, 'notify-alice');
  const bob = await signUp(server.baseUrl, 'notify-bob');
  const wid = alice.workspace.id;
  await alice.rpc.workspaces.setMember({ wid, email: 'notify-bob@lyvely.test', role: 'member' });
  const post = await alice.rpc.messages.create({ wid, data: { text: 'a question' } });

  await alice.rpc.messages.create({ wid, parentId: post.id, data: { text: 'my own reply' } });
  await bob.rpc.messages.create({ wid, parentId: post.id, data: { text: 'an answer' } });

  const [notification, ...rest] = await alice.rpc.notifications.list({});
  expect(rest).toEqual([]);
  expect(notification).toMatchObject({
    type: 'content.replied',
    params: { author: 'notify-bob', text: 'an answer' },
    route: { path: `/stream/${post.id}`, wid },
    actor: { id: bob.user.id, displayName: 'notify-bob' },
    seen: false,
  });

  await alice.rpc.notifications.markSeen({ id: notification!.id });
  expect((await alice.rpc.notifications.list({}))[0]).toMatchObject({ seen: true });
  await bob.rpc.notifications.markSeen({ id: notification!.id });
});

it('notifies existing users about workspace invitations and pages newest first', async () => {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  const alice = await signUp(server.baseUrl, 'notify-invite-alice');
  const carol = await signUp(server.baseUrl, 'notify-invite-carol');
  for (const name of ['One', 'Two']) {
    const group = await alice.rpc.workspaces.create({
      name,
      handle: `notify-${name.toLowerCase()}`,
    });
    await alice.rpc.invitations.send({
      wid: group.id,
      emails: ['notify-invite-carol@lyvely.test'],
    });
  }
  log.mockRestore();

  const [newest, older] = await carol.rpc.notifications.list({});
  expect(newest).toMatchObject({ type: 'workspaces.invited', params: { workspace: 'Two' } });
  expect(await carol.rpc.notifications.list({ before: newest!.id })).toMatchObject([
    { id: older!.id },
  ]);
  expect(await carol.rpc.notifications.list({ after: older!.id })).toMatchObject([
    { id: newest!.id },
  ]);
});

it('welcomes new users with a system message in their private workspace', async () => {
  const dana = await signUp(server.baseUrl, 'welcome-dana');
  const { models } = await dana.rpc.content.stream({ wid: dana.workspace.id });
  expect(models).toMatchObject([
    {
      type: 'system-message',
      content: { text: 'workspaces.intro.private_first' },
      config: { params: {} },
    },
  ]);
});

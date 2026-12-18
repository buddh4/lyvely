import { afterAll, beforeAll, expect, it } from 'vitest';
import { signUp, startTestServer } from './helpers';

let server: Awaited<ReturnType<typeof startTestServer>>;
beforeAll(async () => {
  server = await startTestServer();
});
afterAll(async () => {
  await server?.app.stop();
});

const png = new File(
  [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])],
  'a.png',
  { type: 'image/png' }
);

it('creates private and group workspaces with generated handles', async () => {
  const alice = await signUp(server.baseUrl, 'ws-create-alice');
  const group = await alice.rpc.workspaces.create({ name: 'Book Club!', description: 'Monthly' });
  expect(group).toMatchObject({
    type: 'group',
    role: 'owner',
    description: 'Monthly',
    archived: false,
  });
  expect(group.handle).toMatch(/^book-club-[a-z0-9]+$/);

  const diary = await alice.rpc.workspaces.create({ name: 'Diary', type: 'user' });
  expect(diary).toMatchObject({ type: 'user', visibility: 'member' });
  expect((await alice.rpc.workspaces.mine()).map((w) => w.id)).toEqual(
    expect.arrayContaining([group.id, diary.id])
  );
});

it('lets admins update a workspace and only the owner archive it, which makes it read-only', async () => {
  const alice = await signUp(server.baseUrl, 'ws-archive-alice');
  const bob = await signUp(server.baseUrl, 'ws-archive-bob');
  const { id: wid } = await alice.rpc.workspaces.create({ name: 'Team' });
  await alice.rpc.workspaces.setMember({ wid, email: 'ws-archive-bob@lyvely.test', role: 'admin' });

  expect(
    await bob.rpc.workspaces.update({
      wid,
      name: 'Renamed',
      description: 'About',
      visibility: 'user',
    })
  ).toMatchObject({
    name: 'Renamed',
    description: 'About',
    visibility: 'user',
  });
  await expect(bob.rpc.workspaces.archive({ wid })).rejects.toMatchObject({ code: 'FORBIDDEN' });

  const message = await bob.rpc.messages.create({ wid, data: { text: 'Before' } });
  const archived = await alice.rpc.workspaces.archive({ wid });
  expect(archived).toMatchObject({ archived: true });
  expect(archived.permissions).toEqual(['workspaces.settings.manage']);

  await expect(bob.rpc.messages.create({ wid, data: { text: 'After' } })).rejects.toMatchObject({
    code: 'FORBIDDEN',
  });
  await expect(
    bob.rpc.messages.update({ wid, cid: message.id, data: { text: 'Changed' } })
  ).rejects.toMatchObject({
    code: 'FORBIDDEN',
  });
  expect(await bob.rpc.messages.get({ wid, cid: message.id })).toMatchObject({
    content: { text: 'Before' },
  });
  await expect(bob.rpc.workspaces.update({ wid, name: 'Still settings' })).resolves.toMatchObject({
    archived: true,
  });

  await alice.rpc.workspaces.restore({ wid });
  await expect(bob.rpc.messages.create({ wid, data: { text: 'After' } })).resolves.toBeDefined();
});

it('shows the same account profile in every workspace', async () => {
  const alice = await signUp(server.baseUrl, 'ws-profile-alice');
  const bob = await signUp(server.baseUrl, 'ws-profile-bob');
  const wid = alice.workspace.id;
  await alice.rpc.workspaces.setMember({
    wid,
    email: 'ws-profile-bob@lyvely.test',
    role: 'member',
  });

  await bob.rpc.account.update({ displayName: 'Bobby', description: 'Plays chess' });
  const avatar = await bob.rpc.account.setAvatar({ file: png });
  expect(avatar.guid).toBe(bob.user.id);
  expect(await fetch(`${server.baseUrl}/avatars/${avatar.guid}`).then((r) => r.status)).toBe(200);

  const members = await alice.rpc.workspaces.members({ wid });
  expect(members.find((m) => m.uid === bob.user.id)).toMatchObject({
    displayName: 'Bobby',
    description: 'Plays chess',
    avatar: { guid: avatar.guid },
  });
  expect(members.find((m) => m.uid === alice.user.id)).toMatchObject({
    displayName: 'ws-profile-alice',
    avatar: null,
  });

  const ownMembers = await bob.rpc.workspaces.members({ wid: bob.workspace.id });
  expect(ownMembers.find((m) => m.uid === bob.user.id)).toMatchObject({
    displayName: 'Bobby',
    description: 'Plays chess',
    avatar,
  });
  await bob.rpc.account.update({ description: null });
  expect(await bob.rpc.account.get()).toMatchObject({
    displayName: 'Bobby',
    description: null,
    avatar,
  });
});

it('limits role changes and removals to roles below the actor, and lets members but not owners leave', async () => {
  const alice = await signUp(server.baseUrl, 'ws-members-alice');
  const bob = await signUp(server.baseUrl, 'ws-members-bob');
  const carol = await signUp(server.baseUrl, 'ws-members-carol');
  const wid = alice.workspace.id;
  await alice.rpc.workspaces.setMember({
    wid,
    email: 'ws-members-bob@lyvely.test',
    role: 'moderator',
  });
  await alice.rpc.workspaces.setMember({
    wid,
    email: 'ws-members-carol@lyvely.test',
    role: 'member',
  });
  await alice.rpc.workspaces.setPermission({
    wid,
    permission: 'workspaces.members.manage',
    role: 'moderator',
  });

  await expect(carol.rpc.workspaces.removeMember({ wid, uid: bob.user.id })).rejects.toMatchObject({
    code: 'FORBIDDEN',
  });
  await bob.rpc.workspaces.setMemberRole({ wid, uid: carol.user.id, role: 'guest' });
  await expect(
    bob.rpc.workspaces.setMemberRole({ wid, uid: carol.user.id, role: 'admin' })
  ).rejects.toMatchObject({
    data: { reason: 'forbidden' },
  });
  await expect(bob.rpc.workspaces.removeMember({ wid, uid: alice.user.id })).rejects.toMatchObject({
    data: { reason: 'forbidden' },
  });
  await expect(
    alice.rpc.workspaces.setMemberRole({ wid, uid: alice.user.id, role: 'admin' })
  ).rejects.toMatchObject({
    data: { reason: 'self' },
  });

  await bob.rpc.workspaces.removeMember({ wid, uid: carol.user.id });
  expect((await alice.rpc.workspaces.members({ wid })).map((m) => m.uid)).not.toContain(
    carol.user.id
  );

  await expect(alice.rpc.workspaces.leave({ wid })).rejects.toMatchObject({
    data: { reason: 'owner' },
  });
  await bob.rpc.workspaces.leave({ wid });
  expect((await bob.rpc.workspaces.mine()).map((w) => w.id)).not.toContain(wid);
});

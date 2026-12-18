import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signUp, startTestServer } from './helpers';

let server: Awaited<ReturnType<typeof startTestServer>>;
beforeAll(async () => { server = await startTestServer(); });
afterAll(async () => { await server?.app.stop(); });

/** A group of alice (owner) with bob and dave as members, and an "Editors" group with dave in it. */
async function setUp(prefix: string) {
  const [alice, bob, dave] = await Promise.all(['alice', 'bob', 'dave'].map((name) => signUp(server.baseUrl, `${prefix}-${name}`)));
  const { id: wid } = await alice!.rpc.workspaces.create({ name: 'Team', handle: `${prefix}-team` });
  for (const name of ['bob', 'dave']) {
    await alice!.rpc.workspaces.setMember({ wid, email: `${prefix}-${name}@lyvely.test`, role: 'member' });
  }
  const editors = await alice!.rpc.groups.create({ wid, name: 'Editors', uids: [dave!.user.id] });
  return { alice: alice!, bob: bob!, dave: dave!, wid, editors };
}

describe('member groups', () => {
  it('lets member managers create groups and put members into them', async () => {
    const { alice, bob, dave, wid, editors } = await setUp('groups-manage');
    expect(await bob.rpc.groups.list({ wid })).toEqual([
      { id: editors.id, name: 'Editors', description: null, uids: [dave.user.id] },
    ]);
    await expect(bob.rpc.groups.create({ wid, name: 'Bobs' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(alice.rpc.groups.create({ wid, name: 'Editors' })).rejects.toMatchObject({ code: 'CONFLICT' });

    const outsider = await signUp(server.baseUrl, 'groups-manage-outsider');
    await expect(alice.rpc.groups.update({ wid, id: editors.id, uids: [outsider.user.id] })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    await expect(alice.rpc.groups.create({ wid, name: 'Outsiders', uids: [outsider.user.id] })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });

    // An update renames the group and replaces its members.
    await alice.rpc.groups.update({ wid, id: editors.id, name: 'Writers', uids: [bob.user.id, dave.user.id] });
    expect((await alice.rpc.groups.list({ wid }))[0]).toMatchObject({ name: 'Writers' });
    expect((await alice.rpc.groups.list({ wid }))[0]?.uids.sort()).toEqual([bob.user.id, dave.user.id].sort());
    await alice.rpc.groups.update({ wid, id: editors.id, uids: [dave.user.id] });
    expect((await alice.rpc.groups.list({ wid }))[0]?.uids).toEqual([dave.user.id]);

    // Leaving the workspace takes members out of its groups.
    await alice.rpc.workspaces.removeMember({ wid, uid: dave.user.id });
    expect((await alice.rpc.groups.list({ wid }))[0]?.uids).toEqual([]);
  });

  it('grants workspace permissions to groups besides their role', async () => {
    const { alice, bob, dave, wid, editors } = await setUp('groups-workspace');
    await expect(dave.rpc.tags.create({ wid, name: 'news' })).rejects.toMatchObject({ code: 'FORBIDDEN' });

    await alice.rpc.workspaces.setPermissionGroups({ wid, permission: 'tags.manage', groupIds: [editors.id] });
    expect(await dave.rpc.workspaces.get({ wid })).toMatchObject({ groupIds: [editors.id] });
    expect((await dave.rpc.workspaces.get({ wid })).permissions).toContain('tags.manage');
    await dave.rpc.tags.create({ wid, name: 'news' });
    await expect(bob.rpc.tags.create({ wid, name: 'bobs' })).rejects.toMatchObject({ code: 'FORBIDDEN' });

    const { permissions } = await alice.rpc.workspaces.settings({ wid });
    expect(permissions.find(({ id }) => id === 'tags.manage')).toMatchObject({ groupIds: [editors.id] });
  });

  it('grants content permissions to groups, which a content can replace', async () => {
    const { alice, dave, wid, editors } = await setUp('groups-content');
    const message = await alice.rpc.messages.create({ wid, data: { text: 'by alice' } });
    await alice.rpc.workspaces.setPermissionGroups({ wid, permission: 'content.write', groupIds: [editors.id] });
    expect((await dave.rpc.workspaces.get({ wid })).contentPermissionGroups).toMatchObject({ 'content.write': [editors.id] });
    await dave.rpc.messages.update({ wid, cid: message.id, data: { text: 'by dave' } });

    // An empty list on the content replaces the workspace's groups for it.
    await alice.rpc.content.setPermissionGroups({ wid, cid: message.id, permission: 'content.write', groupIds: [] });
    await expect(dave.rpc.messages.update({ wid, cid: message.id, data: { text: 'again' } })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    const restored = await alice.rpc.content.setPermissionGroups({ wid, cid: message.id, permission: 'content.write', groupIds: null });
    expect(restored.meta.permissionGroups).toEqual({});
    await dave.rpc.messages.update({ wid, cid: message.id, data: { text: 'again' } });
  });

  it('only accepts groups of the same workspace', async () => {
    const first = await setUp('groups-foreign-a');
    const second = await setUp('groups-foreign-b');
    await expect(
      first.alice.rpc.workspaces.setPermissionGroups({ wid: first.wid, permission: 'tags.manage', groupIds: [second.editors.id] })
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});

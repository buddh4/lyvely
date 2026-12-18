import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { memberGroups, tableEvent } from '@lyvely/core/server';
import type { LiveSyncMessage, LiveWorkspaceModel } from '@lyvely/core/shared';
import { openSync, signUp, startTestServer } from './helpers';

let server: Awaited<ReturnType<typeof startTestServer>>;
beforeAll(async () => {
  server = await startTestServer();
});
afterAll(async () => {
  await server?.app.stop();
});

/** A group of alice (owner) with bob and dave as members, and an "Editors" group with dave in it. */
async function setUp(prefix: string) {
  const [alice, bob, dave] = await Promise.all(
    ['alice', 'bob', 'dave'].map((name) => signUp(server.baseUrl, `${prefix}-${name}`))
  );
  const { id: wid } = await alice!.rpc.workspaces.create({
    name: 'Team',
    handle: `${prefix}-team`,
  });
  for (const name of ['bob', 'dave']) {
    await alice!.rpc.workspaces.setMember({
      wid,
      email: `${prefix}-${name}@lyvely.test`,
      role: 'member',
    });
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
    await expect(bob.rpc.groups.create({ wid, name: 'Bobs' })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(alice.rpc.groups.create({ wid, name: 'Editors' })).rejects.toMatchObject({
      code: 'CONFLICT',
    });

    const outsider = await signUp(server.baseUrl, 'groups-manage-outsider');
    // Make the workspace visible so the groups endpoint must enforce its own role check.
    await alice.rpc.workspaces.update({ wid, visibility: 'user' });
    await expect(outsider.rpc.groups.list({ wid })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      alice.rpc.groups.update({ wid, id: editors.id, uids: [outsider.user.id] })
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    await expect(
      alice.rpc.groups.create({ wid, name: 'Outsiders', uids: [outsider.user.id] })
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });

    // An update renames the group and replaces its members.
    await alice.rpc.groups.update({
      wid,
      id: editors.id,
      name: 'Writers',
      uids: [bob.user.id, dave.user.id],
    });
    expect((await alice.rpc.groups.list({ wid }))[0]).toMatchObject({ name: 'Writers' });
    expect((await alice.rpc.groups.list({ wid }))[0]?.uids.sort()).toEqual(
      [bob.user.id, dave.user.id].sort()
    );
    await alice.rpc.groups.update({ wid, id: editors.id, uids: [dave.user.id] });
    expect((await alice.rpc.groups.list({ wid }))[0]?.uids).toEqual([dave.user.id]);

    // Leaving the workspace takes members out of its groups.
    await alice.rpc.workspaces.removeMember({ wid, uid: dave.user.id });
    expect((await alice.rpc.groups.list({ wid }))[0]?.uids).toEqual([]);
  });

  it('rejects duplicate renames and edits to deleted groups', async () => {
    const { alice, wid, editors } = await setUp('groups-conflict');
    const { id } = await alice.rpc.groups.create({ wid, name: 'Writers' });
    await expect(alice.rpc.groups.update({ wid, id, name: editors.name })).rejects.toMatchObject({
      code: 'CONFLICT',
      data: { reason: 'name_taken' },
    });

    await alice.rpc.groups.delete({ wid, id });
    for (const edit of [{ uids: [] }, { name: 'Readers' }]) {
      await expect(alice.rpc.groups.update({ wid, id, ...edit })).rejects.toMatchObject({
        code: 'NOT_FOUND',
        data: { reason: 'not_found' },
      });
    }
  });

  it('rolls back edits if a membership disappears after validation', async () => {
    const { alice, bob, dave, wid, editors } = await setUp('groups-membership-race');
    // Force the foreign key failure at insert time without relying on concurrent request timing.
    const { db } = server.app;
    await db.execute(`CREATE FUNCTION remove_test_membership() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        DELETE FROM memberships WHERE id = NEW.membership_id;
        RETURN NEW;
      END $$`);
    try {
      await db.execute(`CREATE TRIGGER remove_test_membership BEFORE INSERT ON member_group_members
        FOR EACH ROW WHEN (NEW.uid = '${bob.user.id}') EXECUTE FUNCTION remove_test_membership()`);
      await expect(
        alice.rpc.groups.update({ wid, id: editors.id, name: 'Writers', uids: [bob.user.id] })
      ).rejects.toMatchObject({ code: 'BAD_REQUEST', data: { reason: 'not_member' } });
      expect(await alice.rpc.groups.list({ wid })).toMatchObject([
        { name: 'Editors', uids: [dave.user.id] },
      ]);
    } finally {
      await db.execute('DROP TRIGGER IF EXISTS remove_test_membership ON member_group_members');
      await db.execute('DROP FUNCTION remove_test_membership()');
    }
  });

  it('grants workspace permissions to groups besides their role', async () => {
    const { alice, bob, dave, wid, editors } = await setUp('groups-workspace');
    await expect(dave.rpc.tags.create({ wid, name: 'news' })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });

    await alice.rpc.workspaces.setPermissionGroups({
      wid,
      permission: 'tags.manage',
      groupIds: [editors.id],
    });
    expect(await dave.rpc.workspaces.get({ wid })).toMatchObject({ groupIds: [editors.id] });
    expect((await dave.rpc.workspaces.get({ wid })).permissions).toContain('tags.manage');
    await dave.rpc.tags.create({ wid, name: 'news' });
    await expect(bob.rpc.tags.create({ wid, name: 'bobs' })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });

    const { permissions } = await alice.rpc.workspaces.settings({ wid });
    expect(permissions.find(({ id }) => id === 'tags.manage')).toMatchObject({
      groupIds: [editors.id],
    });
  });

  it('blocks group-granted workspace permissions while archived', async () => {
    const { alice, dave, wid, editors } = await setUp('groups-archive');
    await alice.rpc.workspaces.setPermissionGroups({
      wid,
      permission: 'tags.manage',
      groupIds: [editors.id],
    });
    await dave.rpc.tags.create({ wid, name: 'before' });

    await alice.rpc.workspaces.archive({ wid });
    expect((await dave.rpc.workspaces.get({ wid })).permissions).not.toContain('tags.manage');
    await expect(dave.rpc.tags.create({ wid, name: 'after' })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('grants content permissions to groups, which a content can replace', async () => {
    const { alice, dave, wid, editors } = await setUp('groups-content');
    const message = await alice.rpc.messages.create({ wid, data: { text: 'by alice' } });
    await alice.rpc.workspaces.setPermissionGroups({
      wid,
      permission: 'content.write',
      groupIds: [editors.id],
    });
    expect((await dave.rpc.workspaces.get({ wid })).contentPermissionGroups).toMatchObject({
      'content.write': [editors.id],
    });
    await dave.rpc.messages.update({ wid, cid: message.id, data: { text: 'by dave' } });

    // An empty list on the content replaces the workspace's groups for it.
    await alice.rpc.content.setPermissionGroups({
      wid,
      cid: message.id,
      permission: 'content.write',
      groupIds: [],
    });
    await expect(
      dave.rpc.messages.update({ wid, cid: message.id, data: { text: 'again' } })
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    const restored = await alice.rpc.content.setPermissionGroups({
      wid,
      cid: message.id,
      permission: 'content.write',
      groupIds: null,
    });
    expect(restored.meta.permissionGroups).toEqual({});
    await dave.rpc.messages.update({ wid, cid: message.id, data: { text: 'again' } });
  });

  it('takes deleted groups out of permission grants', async () => {
    const { alice, wid, editors } = await setUp('groups-delete');
    const writers = await alice.rpc.groups.create({ wid, name: 'Writers' });
    const message = await alice.rpc.messages.create({ wid, data: { text: 'by alice' } });
    const both = [editors.id, writers.id];
    await alice.rpc.workspaces.setPermissionGroups({
      wid,
      permission: 'tags.manage',
      groupIds: both,
    });
    await alice.rpc.content.setPermissionGroups({
      wid,
      cid: message.id,
      permission: 'content.write',
      groupIds: both,
    });
    await alice.rpc.content.setPermissionGroups({
      wid,
      cid: message.id,
      permission: 'content.delete',
      groupIds: [editors.id],
    });

    await alice.rpc.groups.delete({ wid, id: editors.id });

    const { permissions } = await alice.rpc.workspaces.settings({ wid });
    expect(permissions.find(({ id }) => id === 'tags.manage')).toMatchObject({
      groupIds: [writers.id],
    });
    expect((await alice.rpc.messages.get({ wid, cid: message.id })).meta.permissionGroups).toEqual({
      'content.write': [writers.id],
      'content.delete': [],
    });
    // The remaining grants can be changed again.
    await alice.rpc.workspaces.setPermissionGroups({
      wid,
      permission: 'tags.manage',
      groupIds: [],
    });
    await alice.rpc.content.setPermissionGroups({
      wid,
      cid: message.id,
      permission: 'content.write',
      groupIds: [],
    });
  });

  it('keeps a group when a handler of its deletion fails', async () => {
    const { alice, wid, editors } = await setUp('groups-delete-rollback');
    await alice.rpc.workspaces.setPermissionGroups({
      wid,
      permission: 'tags.manage',
      groupIds: [editors.id],
    });
    const off = server.app.platform.events.on(tableEvent(memberGroups, 'deleted'), () => {
      throw new Error('cleanup failed');
    });
    try {
      await expect(alice.rpc.groups.delete({ wid, id: editors.id })).rejects.toBeDefined();
    } finally {
      off();
    }
    expect((await alice.rpc.groups.list({ wid })).map(({ id }) => id)).toEqual([editors.id]);
    const { permissions } = await alice.rpc.workspaces.settings({ wid });
    expect(permissions.find(({ id }) => id === 'tags.manage')).toMatchObject({
      groupIds: [editors.id],
    });
  });

  it('lets only holders of workspaces.settings.manage manage groups', async () => {
    const { alice, bob, wid, editors } = await setUp('groups-settings-manage');
    // A moderator who may manage members still can't put themselves into a group with its permissions.
    await alice.rpc.workspaces.setMemberRole({ wid, uid: bob.user.id, role: 'moderator' });
    await alice.rpc.workspaces.setPermission({
      wid,
      permission: 'workspaces.members.manage',
      role: 'moderator',
    });
    await expect(
      bob.rpc.groups.update({ wid, id: editors.id, uids: [bob.user.id] })
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      bob.rpc.groups.create({ wid, name: 'Mine', uids: [bob.user.id] })
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(bob.rpc.groups.delete({ wid, id: editors.id })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('grants nothing through groups beyond the max role of a permission', async () => {
    const { alice, dave, wid, editors } = await setUp('groups-max');
    await alice.rpc.workspaces.setPermissionGroups({
      wid,
      permission: 'workspaces.settings.manage',
      groupIds: [editors.id],
    });
    await alice.rpc.workspaces.setPermissionGroups({
      wid,
      permission: 'tags.manage',
      groupIds: [editors.id],
    });

    // `workspaces.settings.manage` can only be granted to admins, so it doesn't reach a member.
    expect((await dave.rpc.workspaces.get({ wid })).permissions).not.toContain(
      'workspaces.settings.manage'
    );
    await expect(dave.rpc.workspaces.settings({ wid })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    expect((await dave.rpc.workspaces.get({ wid })).permissions).toContain('tags.manage');

    // `tags.manage` can only be granted to members, so it doesn't reach a guest.
    await alice.rpc.workspaces.update({ wid, visibility: 'guest' });
    await alice.rpc.workspaces.setMemberRole({ wid, uid: dave.user.id, role: 'guest' });
    expect((await dave.rpc.workspaces.get({ wid })).permissions).not.toContain('tags.manage');
    await expect(dave.rpc.tags.create({ wid, name: 'news' })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('only accepts groups of the same workspace', async () => {
    const first = await setUp('groups-foreign-a');
    const second = await setUp('groups-foreign-b');
    await expect(
      first.alice.rpc.workspaces.setPermissionGroups({
        wid: first.wid,
        permission: 'tags.manage',
        groupIds: [second.editors.id],
      })
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it("keeps the viewer's workspace permissions live as grants and group memberships change", async () => {
    const { alice, dave, wid, editors } = await setUp('groups-live-access');
    const { ws, rpc } = await dave.connect();
    try {
      const sync = await openSync(rpc);
      await sync.subscribe({
        key: 'workspace',
        entity: 'workspaces',
        scope: 'workspace',
        params: { wid },
      });
      const snapshot = await sync.nextFor('workspace');
      expect(snapshot).toMatchObject({
        kind: 'sync.snapshot',
        models: [{ id: wid, groupIds: [editors.id] }],
      });
      expect(
        snapshot.kind === 'sync.snapshot' && (snapshot.models[0] as LiveWorkspaceModel).permissions
      ).not.toContain('tags.manage');

      // A grant to the group changes the workspace row, which reaches the viewer with their permissions.
      await alice.rpc.workspaces.setPermissionGroups({
        wid,
        permission: 'tags.manage',
        groupIds: [editors.id],
      });
      const granted = await sync.nextFor('workspace');
      expect(granted).toMatchObject({ kind: 'sync.upsert', model: { id: wid } });
      expect(
        granted.kind === 'sync.upsert' && (granted.model as LiveWorkspaceModel).permissions
      ).toContain('tags.manage');

      // Leaving the group authorizes the subscription and the viewer's workspaces again, in either order.
      await alice.rpc.groups.update({ wid, id: editors.id, uids: [] });
      const isSnapshotOf = (key: string) => (message: LiveSyncMessage) =>
        message.kind === 'sync.snapshot' && message.key === key;
      const snapshots = [
        await sync.next((m) => isSnapshotOf('workspace')(m) || isSnapshotOf('$workspaces')(m)),
      ];
      snapshots.push(
        await sync.next(
          isSnapshotOf(
            snapshots[0]!.kind === 'sync.snapshot' && snapshots[0]!.key === 'workspace'
              ? '$workspaces'
              : 'workspace'
          )
        )
      );
      for (const snapshot of snapshots) {
        if (snapshot.kind !== 'sync.snapshot') throw new Error('Expected a snapshot');
        const model = snapshot.models.find((m) => m.id === wid) as {
          groupIds: string[];
          permissions: string[];
        };
        expect(model.groupIds).toEqual([]);
        expect(model.permissions).not.toContain('tags.manage');
      }
    } finally {
      ws.close();
    }
  });

  it('syncs groups and their members to the workspace', async () => {
    const { alice, bob, dave, wid, editors } = await setUp('groups-live-list');
    const { ws, rpc } = await bob.connect();
    try {
      const sync = await openSync(rpc);
      await sync.subscribe({
        key: 'groups',
        entity: 'member_groups',
        scope: 'workspace',
        params: { wid },
      });
      await sync.subscribe({
        key: 'members',
        entity: 'member_group_members',
        scope: 'workspace',
        params: { wid },
      });
      expect(await sync.nextFor('groups')).toMatchObject({
        kind: 'sync.snapshot',
        models: [{ id: editors.id, name: 'Editors' }],
      });
      expect(await sync.nextFor('members')).toMatchObject({
        kind: 'sync.snapshot',
        models: [{ groupId: editors.id, uid: dave.user.id, wid }],
      });

      await alice.rpc.groups.update({ wid, id: editors.id, name: 'Writers', uids: [bob.user.id] });
      expect(await sync.nextFor('groups')).toMatchObject({
        kind: 'sync.upsert',
        model: { id: editors.id, name: 'Writers' },
      });
      const changes = [await sync.nextFor('members'), await sync.nextFor('members')];
      expect(changes).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ kind: 'sync.remove' }),
          expect.objectContaining({
            kind: 'sync.upsert',
            model: expect.objectContaining({ uid: bob.user.id }),
          }),
        ])
      );

      await alice.rpc.groups.delete({ wid, id: editors.id });
      expect(await sync.nextFor('groups')).toMatchObject({ kind: 'sync.remove', id: editors.id });
    } finally {
      ws.close();
    }
  });
});

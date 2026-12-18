import { afterAll, beforeAll, expect, it } from 'vitest';
import { signUp, startTestServer } from './helpers';

let server: Awaited<ReturnType<typeof startTestServer>>;
beforeAll(async () => {
  server = await startTestServer();
});
afterAll(async () => {
  await server?.app.stop();
});

/** A group of alice (owner) with carol as moderator and bob and dave as members; bob wrote a message. */
async function setUp(prefix: string) {
  const [alice, bob, carol, dave] = await Promise.all(
    ['alice', 'bob', 'carol', 'dave'].map((name) => signUp(server.baseUrl, `${prefix}-${name}`))
  );
  const { id: wid } = await alice!.rpc.workspaces.create({
    name: 'Team',
    handle: `${prefix}-team`,
  });
  for (const [name, role] of [
    ['bob', 'member'],
    ['carol', 'moderator'],
    ['dave', 'member'],
  ] as const) {
    await alice!.rpc.workspaces.setMember({ wid, email: `${prefix}-${name}@lyvely.test`, role });
  }
  const message = await bob!.rpc.messages.create({ wid, data: { text: 'by bob' } });
  return { alice: alice!, bob: bob!, carol: carol!, dave: dave!, wid, cid: message.id };
}

it('lets authors and moderators edit and delete content by default, but not other members', async () => {
  const { alice, bob, carol, dave, wid, cid } = await setUp('cperm-default');

  await expect(
    dave.rpc.messages.update({ wid, cid, data: { text: 'by dave' } })
  ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  await expect(dave.rpc.messages.delete({ wid, cid })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  await bob.rpc.messages.update({ wid, cid, data: { text: 'by bob, edited' } });
  await carol.rpc.messages.update({ wid, cid, data: { text: 'by carol' } });
  await alice.rpc.messages.update({ wid, cid, data: { text: 'by alice' } });
  await bob.rpc.messages.delete({ wid, cid });
});

it('stops authors from editing their content once they left the workspace', async () => {
  const { bob, wid, cid } = await setUp('cperm-left');
  await bob.rpc.workspaces.leave({ wid });

  await expect(
    bob.rpc.messages.update({ wid, cid, data: { text: 'still mine?' } })
  ).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
});

it('lets a workspace grant content permissions to another content role, within their limits', async () => {
  const { alice, bob, carol, dave, wid, cid } = await setUp('cperm-grant');
  expect((await dave.rpc.workspaces.get({ wid })).contentPermissions).toEqual({
    'content.write': 'moderator',
    'content.delete': 'moderator',
    'content.assign': 'moderator',
    'content.manage': 'manager',
  });

  await alice.rpc.workspaces.setPermission({ wid, permission: 'content.write', role: 'member' });
  expect((await dave.rpc.workspaces.get({ wid })).contentPermissions).toMatchObject({
    'content.write': 'member',
  });
  await dave.rpc.messages.update({ wid, cid, data: { text: 'by dave' } });
  await expect(dave.rpc.messages.delete({ wid, cid })).rejects.toMatchObject({ code: 'FORBIDDEN' });

  // Authors rank above moderators on their own content.
  await alice.rpc.workspaces.setPermission({ wid, permission: 'content.write', role: 'author' });
  await expect(
    carol.rpc.messages.update({ wid, cid, data: { text: 'by carol' } })
  ).rejects.toMatchObject({
    code: 'FORBIDDEN',
  });
  await bob.rpc.messages.update({ wid, cid, data: { text: 'by bob' } });
  await alice.rpc.messages.update({ wid, cid, data: { text: 'by alice' } });

  for (const role of ['owner', 'visitor'] as const) {
    await expect(
      alice.rpc.workspaces.setPermission({ wid, permission: 'content.write', role })
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
  }
  // Content roles are no workspace roles, and global permissions are configured by the server.
  await expect(
    alice.rpc.workspaces.setPermission({ wid, permission: 'messages.create', role: 'author' })
  ).rejects.toMatchObject({
    code: 'BAD_REQUEST',
  });
  await expect(
    alice.rpc.workspaces.setPermission({
      wid,
      permission: 'workspaces.create-group',
      role: 'admin',
    })
  ).rejects.toMatchObject({ code: 'NOT_FOUND' });
});

it('lists content permissions with their content roles in the workspace settings', async () => {
  const { alice, wid } = await setUp('cperm-settings');
  const { permissions } = await alice.rpc.workspaces.settings({ wid });

  expect(permissions.find(({ id }) => id === 'content.write')).toEqual(
    expect.objectContaining({
      type: 'content',
      role: 'moderator',
      roles: ['manager', 'author', 'assignee', 'moderator', 'member'],
    })
  );
  expect(permissions.find(({ id }) => id === 'messages.create')).toMatchObject({
    type: 'workspace',
  });
  expect(permissions.some(({ id }) => id === 'workspaces.create-group')).toBe(false);
});

it('gives managers and assignees their content roles', async () => {
  const { alice, bob, carol, dave, wid, cid } = await setUp('cperm-assign');
  await expect(
    dave.rpc.content.assign({ wid, cid, uid: dave.user.id, role: 'assignee' })
  ).rejects.toMatchObject({
    code: 'FORBIDDEN',
  });

  // Assignees rank above moderators, so they may edit by default.
  const assigned = await carol.rpc.content.assign({
    wid,
    cid,
    uid: dave.user.id,
    role: 'assignee',
  });
  expect(assigned.meta.assigneeIds).toEqual([dave.user.id]);
  await dave.rpc.messages.update({ wid, cid, data: { text: 'by dave' } });
  await expect(
    dave.rpc.content.setPermission({ wid, cid, permission: 'content.write', role: 'author' })
  ).rejects.toMatchObject({
    code: 'FORBIDDEN',
  });

  await alice.rpc.content.assign({ wid, cid, uid: dave.user.id, role: 'manager' });
  await dave.rpc.content.setPermission({ wid, cid, permission: 'content.write', role: 'author' });
  await expect(
    carol.rpc.messages.update({ wid, cid, data: { text: 'by carol' } })
  ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  await bob.rpc.messages.update({ wid, cid, data: { text: 'by bob' } });

  const outsider = await signUp(server.baseUrl, 'cperm-assign-outsider');
  await expect(
    alice.rpc.content.assign({ wid, cid, uid: outsider.user.id, role: 'assignee' })
  ).rejects.toMatchObject({
    code: 'BAD_REQUEST',
  });
  expect(
    (await alice.rpc.content.unassign({ wid, cid, uid: dave.user.id, role: 'manager' })).meta
      .managerIds
  ).toEqual([]);
});

it('overrides content permissions for one content only', async () => {
  const { alice, dave, wid, cid } = await setUp('cperm-override');
  const other = await alice.rpc.messages.create({ wid, data: { text: 'by alice' } });

  const overridden = await alice.rpc.content.setPermission({
    wid,
    cid,
    permission: 'content.write',
    role: 'member',
  });
  expect(overridden.meta.permissions).toEqual({ 'content.write': 'member' });
  await dave.rpc.messages.update({ wid, cid, data: { text: 'by dave' } });
  await expect(
    dave.rpc.messages.update({ wid, cid: other.id, data: { text: 'by dave' } })
  ).rejects.toMatchObject({
    code: 'FORBIDDEN',
  });

  for (const [permission, role, code] of [
    ['messages.create', 'member', 'NOT_FOUND'],
    ['content.write', 'owner', 'BAD_REQUEST'],
  ] as const) {
    await expect(
      alice.rpc.content.setPermission({ wid, cid, permission, role })
    ).rejects.toMatchObject({ code });
  }
  expect(
    (await alice.rpc.content.setPermission({ wid, cid, permission: 'content.write', role: null }))
      .meta.permissions
  ).toEqual({});
  await expect(
    dave.rpc.messages.update({ wid, cid, data: { text: 'again' } })
  ).rejects.toMatchObject({ code: 'FORBIDDEN' });
});

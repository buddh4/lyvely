import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDatabase } from '@lyvely/core/testing';
import { createApp } from '../src/lyvely';
import { openSync, signUp } from './helpers';

let baseUrl: string;
let stop: () => Promise<void>;
beforeAll(async () => {
  const app = await createApp({
    env: { NODE_ENV: 'test' },
    config: { admins: ['org', 'org-rights', 'org-live', 'follow', 'follow-hidden'].map((prefix) => `${prefix}-admin@lyvely.test`) },
    database: await createTestDatabase(),
  }).start({ port: 0 });
  baseUrl = `http://127.0.0.1:${app.address.port}`;
  stop = app.stop;
});
afterAll(async () => { await stop?.(); });

/** An organization of an admin, with erin as member, and a group of the admin with organization visibility. */
async function setUp(prefix: string) {
  const admin = await signUp(baseUrl, `${prefix}-admin`);
  const erin = await signUp(baseUrl, `${prefix}-erin`);
  const frank = await signUp(baseUrl, `${prefix}-frank`);
  const org = await admin.rpc.workspaces.create({ name: 'Company', type: 'organization', visibility: 'member' });
  await admin.rpc.workspaces.setMember({ wid: org.id, email: `${prefix}-erin@lyvely.test`, role: 'member' });
  const team = await admin.rpc.workspaces.create({ name: 'Team', visibility: 'organization' });
  return { admin, erin, frank, org, team };
}

describe('organizations', () => {
  it('lets only users with the global permission create organizations', async () => {
    const user = await signUp(baseUrl, 'org-plain');
    await expect(user.rpc.workspaces.create({ name: 'Mine', type: 'organization' })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('gives members of an organization the role organization in its workspaces', async () => {
    const { admin, erin, frank, org, team } = await setUp('org');
    expect(org).toMatchObject({ type: 'organization', organizationId: null });
    await expect(erin.rpc.workspaces.get({ wid: team.id })).rejects.toMatchObject({ code: 'NOT_FOUND' });

    const added = await admin.rpc.organizations.addWorkspace({ oid: org.id, wid: team.id });
    expect(added.organizationId).toBe(org.id);
    expect(await erin.rpc.workspaces.get({ wid: team.id })).toMatchObject({ role: 'organization' });
    await expect(frank.rpc.workspaces.get({ wid: team.id })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect((await erin.rpc.organizations.workspaces({ oid: org.id })).map((w) => w.id)).toEqual([team.id]);

    await admin.rpc.organizations.removeWorkspace({ wid: team.id });
    await expect(erin.rpc.workspaces.get({ wid: team.id })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('needs the right to add workspaces to the organization and to manage the workspace', async () => {
    const { admin, erin, org, team } = await setUp('org-rights');
    const erinsGroup = await erin.rpc.workspaces.create({ name: 'Erins group' });
    // Erin manages her group and may add workspaces as a member of the organization.
    await erin.rpc.organizations.addWorkspace({ oid: org.id, wid: erinsGroup.id });
    // But she can't add the admin's team, which she doesn't manage.
    await expect(erin.rpc.organizations.addWorkspace({ oid: org.id, wid: team.id })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(admin.rpc.organizations.addWorkspace({ oid: team.id, wid: erinsGroup.id })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(admin.rpc.organizations.addWorkspace({ oid: org.id, wid: org.id })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
  });
});

describe('organization access in live sync', () => {
  it('closes subscriptions when someone leaves the organization', async () => {
    const { admin, erin, org, team } = await setUp('org-live');
    await admin.rpc.organizations.addWorkspace({ oid: org.id, wid: team.id });
    const { ws, rpc } = await erin.connect();
    try {
      const sync = await openSync(rpc);
      await sync.subscribe({ key: 'team', entity: 'workspaces', scope: 'workspace', params: { wid: team.id } });
      expect(await sync.nextFor('team')).toMatchObject({ kind: 'sync.snapshot' });

      await admin.rpc.workspaces.removeMember({ wid: org.id, uid: erin.user.id });
      expect(await sync.nextFor('team')).toMatchObject({ kind: 'sync.closed', code: 'NOT_FOUND' });
    } finally {
      ws.close();
    }
  });
});

describe('follows', () => {
  it('gives followers the role follower until they unfollow', async () => {
    const { admin, frank } = await setUp('follow');
    const blog = await admin.rpc.workspaces.create({ name: 'Blog', visibility: 'user' });

    expect(await frank.rpc.workspaces.get({ wid: blog.id })).toMatchObject({ role: 'user' });
    await frank.rpc.workspaces.follow({ wid: blog.id });
    expect(await frank.rpc.workspaces.get({ wid: blog.id })).toMatchObject({ role: 'follower' });
    expect(await admin.rpc.workspaces.followers({ wid: blog.id })).toEqual([
      expect.objectContaining({ uid: frank.user.id, displayName: 'follow-frank' }),
    ]);

    await frank.rpc.workspaces.unfollow({ wid: blog.id });
    expect(await frank.rpc.workspaces.get({ wid: blog.id })).toMatchObject({ role: 'user' });
  });

  it('only lets users follow workspaces they can see', async () => {
    const { admin, frank } = await setUp('follow-hidden');
    const hidden = await admin.rpc.workspaces.create({ name: 'Hidden', visibility: 'member' });
    await expect(frank.rpc.workspaces.follow({ wid: hidden.id })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

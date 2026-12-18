import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDatabase } from '@lyvely/core/testing';
import { createApp } from '../src/lyvely';
import { openSync, signUp } from './helpers';

let baseUrl: string;
let stop: () => Promise<void>;
beforeAll(async () => {
  const app = await createApp({
    env: { NODE_ENV: 'test' },
    config: {
      admins: ['org', 'org-rights', 'org-groups', 'org-live', 'follow', 'follow-hidden'].map(
        (prefix) => `${prefix}-admin@lyvely.test`
      ),
    },
    database: await createTestDatabase(),
  }).start({ port: 0 });
  baseUrl = `http://127.0.0.1:${app.address.port}`;
  stop = app.stop;
});
afterAll(async () => {
  await stop?.();
});

/** An organization of an admin, with erin as member, and a workspace of the admin in it with organization visibility. */
async function setUp(prefix: string) {
  const admin = await signUp(baseUrl, `${prefix}-admin`);
  const erin = await signUp(baseUrl, `${prefix}-erin`);
  const frank = await signUp(baseUrl, `${prefix}-frank`);
  const org = await admin.rpc.workspaces.create({
    name: 'Company',
    type: 'organization',
    visibility: 'member',
  });
  await admin.rpc.workspaces.setMember({
    wid: org.id,
    email: `${prefix}-erin@lyvely.test`,
    role: 'member',
  });
  const team = await admin.rpc.workspaces.create({
    name: 'Team',
    visibility: 'organization',
    oid: org.id,
  });
  return { admin, erin, frank, org, team };
}

describe('organizations', () => {
  it('lets only users with the global permission create organizations', async () => {
    const user = await signUp(baseUrl, 'org-plain');
    await expect(
      user.rpc.workspaces.create({ name: 'Mine', type: 'organization' })
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('gives members of an organization the role organization in its workspaces', async () => {
    const { erin, frank, org, team } = await setUp('org');
    expect(org).toMatchObject({ type: 'organization', organizationId: null });
    expect(team.organizationId).toBe(org.id);
    expect(await erin.rpc.workspaces.get({ wid: team.id })).toMatchObject({ role: 'organization' });
    await expect(frank.rpc.workspaces.get({ wid: team.id })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect((await erin.rpc.organizations.workspaces({ oid: org.id })).map((w) => w.id)).toEqual([
      team.id,
    ]);
  });

  it('only creates workspaces in organizations their creator may create them in', async () => {
    const { admin, erin, frank, org, team } = await setUp('org-rights');
    // Members may create workspaces in the organization by default, others don't even see it.
    const erins = await erin.rpc.workspaces.create({ name: 'Erins group', oid: org.id });
    expect(erins.organizationId).toBe(org.id);
    await expect(
      frank.rpc.workspaces.create({ name: 'Franks group', oid: org.id })
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    // Organizations belong to no organization, and only organizations have workspaces.
    await expect(
      admin.rpc.workspaces.create({ name: 'Branch', type: 'organization', oid: org.id })
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(
      admin.rpc.workspaces.create({ name: 'Sub team', oid: team.id })
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
  });

  it('lets members create workspaces through a group of the organization', async () => {
    const { admin, erin, org } = await setUp('org-groups');
    await admin.rpc.workspaces.setPermission({
      wid: org.id,
      permission: 'organizations.create-workspace',
      role: 'admin',
    });
    await expect(
      erin.rpc.workspaces.create({ name: 'Erins group', oid: org.id })
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });

    const founders = await admin.rpc.groups.create({
      wid: org.id,
      name: 'Founders',
      uids: [erin.user.id],
    });
    await admin.rpc.workspaces.setPermissionGroups({
      wid: org.id,
      permission: 'organizations.create-workspace',
      groupIds: [founders.id],
    });
    const created = await erin.rpc.workspaces.create({ name: 'Erins group', oid: org.id });
    expect(created.organizationId).toBe(org.id);
  });
});

describe('organization access in live sync', () => {
  it('closes subscriptions when someone leaves the organization', async () => {
    const { admin, erin, org, team } = await setUp('org-live');
    const { ws, rpc } = await erin.connect();
    try {
      const sync = await openSync(rpc);
      await sync.subscribe({
        key: 'team',
        entity: 'workspaces',
        scope: 'workspace',
        params: { wid: team.id },
      });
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
    await expect(frank.rpc.workspaces.follow({ wid: hidden.id })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});

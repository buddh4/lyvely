import { afterAll, beforeAll, expect, it } from 'vitest';
import { content, tableEvent } from '@lyvely/core/server';
import { signUp, startTestServer } from './helpers';

let server: Awaited<ReturnType<typeof startTestServer>>;
beforeAll(async () => {
  server = await startTestServer();
});
afterAll(async () => {
  await server?.app.stop();
});

it('manages the tags of a workspace', async () => {
  const alice = await signUp(server.baseUrl, 'tags-alice');
  const wid = alice.workspace.id;
  const work = await alice.rpc.tags.create({ wid, name: 'Work', color: '#3b82f6' });
  await expect(alice.rpc.tags.create({ wid, name: 'work' })).rejects.toMatchObject({
    data: { reason: 'name_taken' },
  });

  await alice.rpc.tags.update({ wid, id: work.id, name: 'Job', archived: true });
  expect(await alice.rpc.tags.list({ wid })).toMatchObject([
    { id: work.id, name: 'Job', archived: true },
  ]);
});

it('tags content by name and filters the stream by tag', async () => {
  const alice = await signUp(server.baseUrl, 'tagging-alice');
  const wid = alice.workspace.id;
  const tagged = await alice.rpc.messages.create({
    wid,
    data: { text: 'tagged' },
    tagNames: ['Home', 'home', 'Garden'],
  });
  await alice.rpc.messages.create({ wid, data: { text: 'plain' } });

  const all = await alice.rpc.tags.list({ wid });
  expect(all.map((tag) => tag.name)).toEqual(['Garden', 'Home']);
  expect(tagged.tagIds.sort()).toEqual(all.map((tag) => tag.id).sort());

  const home = all.find((tag) => tag.name === 'Home')!;
  const page = await alice.rpc.content.stream({ wid, tagIds: [home.id] });
  expect(page.models.map((model) => model.id)).toEqual([tagged.id]);

  const updated = await alice.rpc.messages.update({
    wid,
    cid: tagged.id,
    data: { text: 'tagged' },
    tagNames: [],
  });
  expect(updated.tagIds).toEqual([]);
});

it('only creates new tags for those who may manage them', async () => {
  const alice = await signUp(server.baseUrl, 'tag-rights-alice');
  const bob = await signUp(server.baseUrl, 'tag-rights-bob');
  const wid = alice.workspace.id;
  await alice.rpc.workspaces.setMember({
    wid,
    email: 'tag-rights-bob@lyvely.test',
    role: 'member',
  });
  await alice.rpc.tags.create({ wid, name: 'Known' });

  const message = await bob.rpc.messages.create({
    wid,
    data: { text: 'hi' },
    tagNames: ['Known', 'Unknown'],
  });
  expect(message.tagIds).toHaveLength(1);
  await expect(bob.rpc.tags.create({ wid, name: 'Mine' })).rejects.toMatchObject({
    code: 'FORBIDDEN',
  });
});

it('archives content out of the stream and restores it', async () => {
  const alice = await signUp(server.baseUrl, 'archive-alice');
  const bob = await signUp(server.baseUrl, 'archive-bob');
  // Groups start without a welcome message, so the stream holds only this test's content.
  const { id: wid } = await alice.rpc.workspaces.create({ name: 'Group', handle: 'archive-group' });
  await alice.rpc.workspaces.setMember({ wid, email: 'archive-bob@lyvely.test', role: 'member' });
  const message = await alice.rpc.messages.create({ wid, data: { text: 'old news' } });

  await expect(bob.rpc.content.archive({ wid, cid: message.id })).rejects.toMatchObject({
    code: 'FORBIDDEN',
  });
  expect(await alice.rpc.content.archive({ wid, cid: message.id })).toMatchObject({
    meta: { archived: true },
  });
  expect((await alice.rpc.content.stream({ wid })).models).toEqual([]);
  expect((await alice.rpc.content.stream({ wid, archived: true })).models.map((m) => m.id)).toEqual(
    [message.id]
  );

  await alice.rpc.content.restore({ wid, cid: message.id });
  expect((await alice.rpc.content.stream({ wid })).models.map((m) => m.id)).toEqual([message.id]);
});

it('rolls back auto-created tags when content creation or update fails', async () => {
  const alice = await signUp(server.baseUrl, 'tag-rollback-alice');
  const wid = alice.workspace.id;

  const offCreate = server.app.platform.events.on(tableEvent(content, 'created'), () => {
    throw new Error('reject content create');
  });
  try {
    await expect(
      alice.rpc.messages.create({ wid, data: { text: 'fail' }, tagNames: ['OrphanCreate'] })
    ).rejects.toBeDefined();
  } finally {
    offCreate();
  }
  expect(await alice.rpc.tags.list({ wid })).toEqual([]);

  const saved = await alice.rpc.messages.create({ wid, data: { text: 'ok' } });
  const offUpdate = server.app.platform.events.on(tableEvent(content, 'updated'), () => {
    throw new Error('reject content update');
  });
  try {
    await expect(
      alice.rpc.messages.update({
        wid,
        cid: saved.id,
        data: { text: 'fail' },
        tagNames: ['OrphanUpdate'],
      })
    ).rejects.toBeDefined();
  } finally {
    offUpdate();
  }
  expect(await alice.rpc.tags.list({ wid })).toEqual([]);
});

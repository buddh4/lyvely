import { afterAll, beforeAll, expect, it } from 'vitest';
import { tableEvent, users } from '@lyvely/core/server';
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

it('stores and serves user avatars', async () => {
  const alice = await signUp(server.baseUrl, 'avatar-alice');
  expect(await fetch(`${server.baseUrl}/avatars/${alice.user.id}`).then((r) => r.status)).toBe(404);

  const avatar = await alice.rpc.account.setAvatar({ file: png });
  expect(avatar).toMatchObject({ guid: alice.user.id });
  expect(await alice.rpc.account.get()).toMatchObject({
    avatar: { guid: alice.user.id, timestamp: avatar.timestamp },
  });

  const response = await fetch(`${server.baseUrl}/avatars/${alice.user.id}?v=${avatar.timestamp}`);
  expect(response.headers.get('content-type')).toBe('image/png');
  expect(response.headers.get('cache-control')).toContain('immutable');
  expect(new Uint8Array(await response.arrayBuffer()).slice(0, 4)).toEqual(
    new Uint8Array([0x89, 0x50, 0x4e, 0x47])
  );
});

it('only accepts images and leaves workspace avatars to those who manage the workspace', async () => {
  const alice = await signUp(server.baseUrl, 'avatar-ws-alice');
  const bob = await signUp(server.baseUrl, 'avatar-ws-bob');
  const wid = alice.workspace.id;
  await alice.rpc.workspaces.setMember({ wid, email: 'avatar-ws-bob@lyvely.test', role: 'member' });

  const html = new File(['<script>alert(1)</script>'], 'a.png', { type: 'image/png' });
  await expect(alice.rpc.account.setAvatar({ file: html })).rejects.toMatchObject({
    data: { reason: 'invalid_image' },
  });
  await expect(bob.rpc.workspaces.setAvatar({ wid, file: png })).rejects.toMatchObject({
    code: 'FORBIDDEN',
  });

  await alice.rpc.workspaces.setAvatar({ wid, file: png });
  expect(await bob.rpc.workspaces.get({ wid })).toMatchObject({ avatar: { guid: wid } });
  expect(await fetch(`${server.baseUrl}/avatars/${wid}`).then((r) => r.status)).toBe(200);
});

it('keeps the existing avatar file untouched when the update transaction rolls back', async () => {
  const alice = await signUp(server.baseUrl, 'avatar-rollback-alice');
  const jpeg = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 4, 5, 6])], 'a.jpg', {
    type: 'image/jpeg',
  });
  await alice.rpc.account.setAvatar({ file: jpeg });

  const off = server.app.platform.events.on(tableEvent(users, 'updated'), () => {
    throw new Error('avatar update rejected');
  });
  try {
    await expect(alice.rpc.account.setAvatar({ file: png })).rejects.toBeDefined();
  } finally {
    off();
  }

  const response = await fetch(`${server.baseUrl}/avatars/${alice.user.id}`);
  expect(response.headers.get('content-type')).toBe('image/jpeg');
  expect(new Uint8Array(await response.arrayBuffer()).slice(0, 3)).toEqual(
    new Uint8Array([0xff, 0xd8, 0xff])
  );
});

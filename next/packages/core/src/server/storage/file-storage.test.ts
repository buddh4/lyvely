import { mkdir, mkdtemp, readFile, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { LocalFileStorage } from './file-storage';

let root: string;
let outside: string;
let storage: LocalFileStorage;
const png = { contentType: 'image/png' };

beforeEach(async () => {
  const base = await mkdtemp(join(tmpdir(), 'lyvely-storage-'));
  root = join(base, 'root');
  outside = join(base, 'outside');
  await mkdir(root);
  await mkdir(outside);
  await writeFile(join(outside, 'secret'), 'secret');
  storage = new LocalFileStorage(root);
});

it('stores, reads and deletes files', async () => {
  await storage.put('avatars/abc', new Uint8Array([1, 2, 3]), png);
  expect(await storage.get('avatars/abc')).toEqual(Buffer.from([1, 2, 3]));
  await storage.delete('avatars/abc');
  expect(await storage.get('avatars/abc')).toBeUndefined();
  await storage.delete('avatars/abc');
});

it('returns nothing for missing files and folders', async () => {
  expect(await storage.get('nothing/here')).toBeUndefined();
});

describe('refuses keys that could leave the folder', () => {
  it.each([
    '../outside/secret',
    'avatars/../../outside/secret',
    '/etc/passwd',
    '',
    '.',
    '..',
    'avatars/..',
    'a/../b',
    'a//b',
    'a/',
    'a\\b',
    'a\0b',
    'secret.txt',
  ])('%j', async (key) => {
    await expect(storage.get(key)).rejects.toThrow('Invalid file key');
    await expect(storage.put(key, new Uint8Array([1]), png)).rejects.toThrow('Invalid file key');
    await expect(storage.delete(key)).rejects.toThrow('Invalid file key');
  });
});

describe('never follows symlinks out of the folder', () => {
  it('in a folder', async () => {
    await symlink(outside, join(root, 'link'));
    await expect(storage.get('link/secret')).rejects.toThrow('leaves the storage folder');
    await expect(storage.put('link/new', new Uint8Array([1]), png)).rejects.toThrow(
      'leaves the storage folder'
    );
    await expect(storage.delete('link/secret')).rejects.toThrow('leaves the storage folder');
    expect(await readFile(join(outside, 'secret'), 'utf8')).toBe('secret');
  });

  it('as the file itself', async () => {
    await symlink(join(outside, 'secret'), join(root, 'file'));
    await expect(storage.get('file')).rejects.toThrow('is a symlink');
    await expect(storage.put('file', new Uint8Array([1]), png)).rejects.toThrow('is a symlink');
    expect(await readFile(join(outside, 'secret'), 'utf8')).toBe('secret');
  });
});

it('works with a storage folder that is itself a symlink', async () => {
  const linkedRoot = join(outside, 'linked-root');
  await symlink(root, linkedRoot);
  const linked = new LocalFileStorage(linkedRoot);
  await linked.put('avatars/abc', new Uint8Array([4]), png);
  expect(await storage.get('avatars/abc')).toEqual(Buffer.from([4]));
});

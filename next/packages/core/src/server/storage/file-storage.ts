import { lstat, mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';

export interface PutFileOptions {
  /** MIME type of the file, e.g. `image/png`. Object stores keep it as the object's `Content-Type`. */
  contentType: string;
}

/**
 * Stores files by key, e.g. `avatars/<id>`. Pass your own to `createLyvelyServer` for object storage, where a storage
 * is one bucket and keys are object keys.
 */
export interface FileStorage {
  put(key: string, data: Uint8Array, options: PutFileOptions): Promise<void>;
  /** The file, or `undefined` if there is none. */
  get(key: string): Promise<Uint8Array | undefined>;
  delete(key: string): Promise<void>;
}

/** Segments of letters, digits, `-` and `_`, separated by `/`. Rules out `..`, absolute paths and odd characters. */
const KEY_PATTERN = /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*$/;

export function isValidFileKey(key: string): boolean {
  return KEY_PATTERN.test(key);
}

const isMissing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';

/**
 * Keeps files in a folder on the local disk. Keys are made by the server, but they are checked anyway, and so are
 * symlinks: a symlink in the folder never leads to a file outside of it.
 */
export class LocalFileStorage implements FileStorage {
  private readonly root: string;
  private realRoot?: Promise<string>;

  constructor(dir: string) {
    this.root = resolve(dir);
  }

  private path(key: string) {
    if (!isValidFileKey(key)) throw new Error(`Invalid file key "${key}"`);
    return join(this.root, ...key.split('/'));
  }

  /** Fails if `path` resolves to a location outside of the storage folder. */
  private async assertInside(path: string) {
    this.realRoot ??= mkdir(this.root, { recursive: true }).then(() => realpath(this.root));
    const root = await this.realRoot;
    const real = await realpath(path);
    if (real !== root && !real.startsWith(root + sep)) {
      throw new Error(`File path leaves the storage folder: ${path}`);
    }
  }

  /** Fails if the file itself is a symlink, which reading or writing it would follow. */
  private async assertNoSymlink(path: string) {
    try {
      if ((await lstat(path)).isSymbolicLink()) throw new Error(`File is a symlink: ${path}`);
    } catch (error) {
      if (!isMissing(error)) throw error;
    }
  }

  /** The local disk has no place for the content type; callers that need it keep it themselves. */
  async put(key: string, data: Uint8Array, _options: PutFileOptions) {
    const path = this.path(key);
    await mkdir(dirname(path), { recursive: true });
    await this.assertInside(dirname(path));
    await this.assertNoSymlink(path);
    await writeFile(path, data);
  }

  async get(key: string) {
    const path = this.path(key);
    try {
      await this.assertInside(dirname(path));
      await this.assertNoSymlink(path);
      return await readFile(path);
    } catch (error) {
      if (isMissing(error)) return undefined;
      throw error;
    }
  }

  async delete(key: string) {
    const path = this.path(key);
    try {
      await this.assertInside(dirname(path));
    } catch (error) {
      if (isMissing(error)) return;
      throw error;
    }
    await rm(path, { force: true });
  }
}

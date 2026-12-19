import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { fail, ok, type Result } from '../common/result';
import type { Db } from '../db/database';
import { crudTransaction } from '../db/table-crud';
import type { LyvelyPlatform } from '../platform/platform';
import type { FileStorage } from '../storage/file-storage';
import { users } from '../users/users.tables';
import { workspaces } from '../workspaces/workspaces.tables';

const MAX_AVATAR_BYTES = 1024 * 1024;

/** Image types by their first bytes, so a file's claimed type can't smuggle in something else. */
const SIGNATURES: { type: string; bytes: number[] }[] = [
  { type: 'image/jpeg', bytes: [0xff, 0xd8, 0xff] },
  { type: 'image/png', bytes: [0x89, 0x50, 0x4e, 0x47] },
  { type: 'image/webp', bytes: [0x52, 0x49, 0x46, 0x46] },
];

export const AvatarInput = z.file().max(MAX_AVATAR_BYTES);

/** An avatar as clients show it: the id it is served by, and a timestamp that changes with every upload. */
export interface AvatarModel {
  guid: string;
  timestamp: number;
}

export function toAvatarModel(id: string, updatedAt: Date | null): AvatarModel | null {
  return updatedAt ? { guid: id, timestamp: updatedAt.getTime() } : null;
}

const avatarKey = (id: string) => `avatars/${id}`;

/**
 * Stores the avatar of a user or workspace.
 * Only JPEG, PNG and WebP images are accepted.
 */
export async function setAvatar(
  db: Db,
  platform: LyvelyPlatform,
  owner: { kind: 'user' | 'workspace'; id: string },
  file: File
): Promise<Result<AvatarModel, 'invalid_image'>> {
  const data = new Uint8Array(await file.arrayBuffer());
  const type = SIGNATURES.find(({ bytes }) => bytes.every((byte, i) => data[i] === byte))?.type;
  if (!type) return fail('invalid_image');

  const values = { avatarType: type, avatarUpdatedAt: new Date() };
  await crudTransaction(db, platform, async ({ crud }) => {
    if (owner.kind === 'user') {
      await crud.update(users, owner.id, values);
    } else {
      await crud.update(workspaces, owner.id, values);
    }
    await platform.storage.put(avatarKey(owner.id), data, { contentType: type });
  });
  return ok({ guid: owner.id, timestamp: values.avatarUpdatedAt.getTime() });
}

/** The avatar image of a user or workspace id, or `undefined`. */
export async function getAvatar(db: Db, storage: FileStorage, id: string) {
  if (!z.uuid().safeParse(id).success) return undefined;
  const [owner] = await db
    .select({ type: users.avatarType })
    .from(users)
    .where(eq(users.id, id))
    .union(db.select({ type: workspaces.avatarType }).from(workspaces).where(eq(workspaces.id, id)))
    .limit(1);
  if (!owner?.type) return undefined;
  const data = await storage.get(avatarKey(id));
  return data && { type: owner.type, data };
}

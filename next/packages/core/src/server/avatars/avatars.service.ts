import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { fail, ok, type Result } from '../common/result';
import type { Db } from '../db/database';
import type { FileStorage } from '../storage/file-storage';
import { users } from '../users/users.tables';
import { memberships, workspaces } from '../workspaces/workspaces.tables';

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
 * Stores the avatar of a user, a workspace or a membership, i.e. a member's avatar in one workspace.
 * Only JPEG, PNG and WebP images are accepted.
 */
export async function setAvatar(
  db: Db,
  storage: FileStorage,
  owner: { kind: 'user' | 'workspace' | 'membership'; id: string },
  file: File
): Promise<Result<AvatarModel, 'invalid_image'>> {
  const data = new Uint8Array(await file.arrayBuffer());
  const type = SIGNATURES.find(({ bytes }) => bytes.every((byte, i) => data[i] === byte))?.type;
  if (!type) return fail('invalid_image');

  await storage.put(avatarKey(owner.id), data, { contentType: type });
  const values = { avatarType: type, avatarUpdatedAt: new Date() };
  if (owner.kind === 'user') {
    await db.update(users).set(values).where(eq(users.id, owner.id));
  } else if (owner.kind === 'workspace') {
    await db.update(workspaces).set(values).where(eq(workspaces.id, owner.id));
  } else {
    await db.update(memberships).set(values).where(eq(memberships.id, owner.id));
  }
  return ok({ guid: owner.id, timestamp: values.avatarUpdatedAt.getTime() });
}

/** The avatar image of a user, workspace or membership id, or `undefined`. */
export async function getAvatar(db: Db, storage: FileStorage, id: string) {
  if (!z.uuid().safeParse(id).success) return undefined;
  const [owner] = await db
    .select({ type: users.avatarType })
    .from(users)
    .where(eq(users.id, id))
    .union(db.select({ type: workspaces.avatarType }).from(workspaces).where(eq(workspaces.id, id)))
    .union(db.select({ type: memberships.avatarType }).from(memberships).where(eq(memberships.id, id)))
    .limit(1);
  if (!owner?.type) return undefined;
  const data = await storage.get(avatarKey(id));
  return data && { type: owner.type, data };
}

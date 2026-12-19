import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { z } from 'zod';
import type { MembershipRole } from '@/shared';
import type { Db } from '../db/database';
import { crudTransaction } from '../db/table-crud';
import type { LyvelyPlatform } from '../platform/platform';
import type { SessionUser } from '../rpc/context';
import { findUserByEmail } from '../users/users.service';
import { users } from '../users/users.tables';
import { setMembership } from '../workspaces/workspaces.service';
import { workspaces } from '../workspaces/workspaces.tables';
import { invitations, type InvitationRow } from './invitations.tables';
import { notify } from '../notifications/notifications.service';

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const hashSecret = (secret: string) => createHash('sha256').update(secret).digest();

const pending = () => and(isNull(invitations.acceptedAt), gt(invitations.expiresAt, new Date()));

/** Invites each email, replacing an earlier invitation of the same email to the same place. */
export async function sendInvitations(
  db: Db,
  platform: LyvelyPlatform,
  inviter: SessionUser,
  input: { workspace?: { id: string; name: string }; emails: string[]; role: MembershipRole }
): Promise<void> {
  const { appName, appUrl } = platform.config;
  if (!appUrl) throw new Error('Set LYVELY_APP_URL or appUrl to send invitations');
  const wid = input.workspace?.id ?? null;

  for (const email of new Set(input.emails.map((e) => e.toLowerCase()))) {
    const secret = randomBytes(32).toString('hex');
    const row = await crudTransaction(db, platform, async ({ crud }) => {
      await crud.delete(
        invitations,
        and(
          eq(invitations.email, email),
          wid ? eq(invitations.wid, wid) : isNull(invitations.wid),
          isNull(invitations.acceptedAt)
        )
      );
      return crud.insert(invitations, {
        wid,
        email,
        role: input.role,
        invitedBy: inviter.id,
        tokenHash: hashSecret(secret).toString('hex'),
        expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
      });
    });

    // People with an account also see workspace invitations in the app.
    const invitee = input.workspace ? await findUserByEmail(db, email) : undefined;
    if (invitee && input.workspace) {
      await notify(db, platform.live, {
        uids: [invitee.id],
        type: 'workspaces.invited',
        params: { inviter: inviter.displayName, workspace: input.workspace.name },
        route: { path: '/accept-invitation', query: { pid: input.workspace.id } },
        actorId: inviter.id,
      });
    }

    const link = new URL('/mail-invitation', appUrl);
    link.searchParams.set('t', `${row!.id}.${secret}`);
    const target = input.workspace ? `the workspace ${input.workspace.name}` : appName;
    await platform.mail.send({
      to: email,
      subject: `${inviter.displayName} invited you to ${target}`,
      text: `${inviter.displayName} invited you to join ${target} on ${appName}. The link expires in 7 days.\n\n${link}`,
    });
  }
}

/** The pending invitation of a token, or `undefined` for unknown, used and expired ones. */
export async function findInvitationByToken(
  db: Db,
  token: string
): Promise<InvitationRow | undefined> {
  const [id = '', secret = ''] = token.split('.');
  if (!z.uuid().safeParse(id).success) return undefined;
  const [row] = await db
    .select()
    .from(invitations)
    .where(and(eq(invitations.id, id), pending()))
    .limit(1);
  if (!row || !timingSafeEqual(Buffer.from(row.tokenHash, 'hex'), hashSecret(secret))) {
    return undefined;
  }
  return row;
}

/** The pending invitation of a user's email to a workspace. */
export async function findPendingInvitation(db: Db, wid: string, email: string) {
  const [row] = await db
    .select()
    .from(invitations)
    .where(and(eq(invitations.wid, wid), eq(invitations.email, email.toLowerCase()), pending()))
    .limit(1);
  return row;
}

/** What the invitation screens show. */
export async function toInvitationInfo(db: Db, invitation: InvitationRow) {
  const [inviter] = await db
    .select()
    .from(users)
    .where(eq(users.id, invitation.invitedBy))
    .limit(1);
  const [workspace] = invitation.wid
    ? await db.select().from(workspaces).where(eq(workspaces.id, invitation.wid)).limit(1)
    : [];
  return {
    email: invitation.email,
    wid: invitation.wid,
    workspaceName: workspace?.name ?? null,
    inviter: { id: invitation.invitedBy, displayName: inviter?.displayName ?? '' },
    hasAccount: !!(await findUserByEmail(db, invitation.email)),
  };
}

/** Adds the user to the invited workspace and uses the invitation up. */
export async function acceptInvitation(
  db: Db,
  platform: LyvelyPlatform,
  invitation: InvitationRow,
  uid: string
) {
  await crudTransaction(db, platform, async ({ tx, crud }) => {
    if (invitation.wid) {
      await setMembership(tx, platform, invitation.wid, uid, invitation.role);
    }
    await crud.update(invitations, invitation.id, { acceptedAt: new Date() });
  });
}

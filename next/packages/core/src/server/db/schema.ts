// Core tables, read by drizzle-kit to generate migrations.
export { users } from '../users/users.tables';
export { sessions } from '../auth/sessions.tables';
export { userOtps } from '../auth/otp.tables';
export {
  workspaces,
  memberships,
  follows,
  memberGroups,
  memberGroupMembers,
} from '../workspaces/workspaces.tables';
export { content } from '../content/content.tables';
export { invitations } from '../invitations/invitations.tables';
export { tags } from '../tags/tags.tables';
export { notifications } from '../notifications/notifications.tables';
export { scoreEntries } from '../scores/scores.tables';

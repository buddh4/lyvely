import { authRouter } from '../auth/auth.router';
import { appRouter } from './app.router';
import { contentRouter } from '../content/content.router';
import { invitationsRouter } from '../invitations/invitations.router';
import { tagsRouter } from '../tags/tags.router';
import { notificationsRouter } from '../notifications/notifications.router';
import { accountRouter } from '../users/account.router';
import { usersRouter } from '../users/users.router';
import { liveRouter } from '../live/live.router';
import { workspacesRouter } from '../workspaces/workspaces.router';
import { organizationsRouter } from '../workspaces/organizations.router';
import { groupsRouter } from '../workspaces/groups.router';

export const coreRouter = {
  app: appRouter,
  auth: authRouter,
  workspaces: workspacesRouter,
  organizations: organizationsRouter,
  groups: groupsRouter,
  content: contentRouter,
  invitations: invitationsRouter,
  tags: tagsRouter,
  notifications: notificationsRouter,
  account: accountRouter,
  users: usersRouter,
  live: liveRouter,
};

export type CoreRouter = typeof coreRouter;

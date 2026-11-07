import { authRouter } from '../auth/auth.router';
import { appRouter } from './app.router';
import { contentRouter } from '../content/content.router';
import { invitationsRouter } from '../invitations/invitations.router';
import { liveRouter } from '../live/live.router';
import { workspacesRouter } from '../workspaces/workspaces.router';

export const coreRouter = {
  app: appRouter,
  auth: authRouter,
  workspaces: workspacesRouter,
  content: contentRouter,
  invitations: invitationsRouter,
  live: liveRouter,
};

export type CoreRouter = typeof coreRouter;

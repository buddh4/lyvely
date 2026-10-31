import { authRouter } from '../auth/auth.router';
import { appRouter } from './app.router';
import { contentRouter } from '../content/content.router';
import { liveRouter } from '../live/live.router';
import { profilesRouter } from '../profiles/profiles.router';

export const coreRouter = {
  app: appRouter,
  auth: authRouter,
  profiles: profilesRouter,
  content: contentRouter,
  live: liveRouter,
};

export type CoreRouter = typeof coreRouter;

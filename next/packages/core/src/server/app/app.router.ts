import { publicProcedure } from '../rpc/procedures';

export const appRouter = {
  /** Public settings the web app loads on start. */
  config: publicProcedure.handler(({ context }) => {
    const { appName, docUrl, registrationMode, visitors } = context.platform.config;
    return { appName, docUrl, registrationMode, visitors };
  }),
};

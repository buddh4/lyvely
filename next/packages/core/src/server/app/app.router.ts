import { publicProcedure } from '../rpc/procedures';

export const appRouter = {
  /** Public settings the web app loads on start. */
  config: publicProcedure.handler(({ context }) => {
    const { platform } = context;
    const { appName, docUrl, contactMail, registrationMode, visitors } = platform.config;
    /** Ids of the enabled global features. */
    const features = platform
      .listFeatures('global')
      .filter((feature) => platform.isFeatureEnabled(feature))
      .map((feature) => feature.id);
    return { appName, docUrl, contactMail, registrationMode, visitors, features };
  }),
};

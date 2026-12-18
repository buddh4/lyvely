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
    /** Ids of the global permissions of visitors, who have no account to carry them. */
    const visitorPermissions = platform
      .listPermissions('global')
      .filter((permission) => platform.hasPermission(permission, 'visitor'))
      .map((permission) => permission.id);
    return {
      appName,
      docUrl,
      contactMail,
      registrationMode,
      visitors,
      features,
      visitorPermissions,
    };
  }),
};

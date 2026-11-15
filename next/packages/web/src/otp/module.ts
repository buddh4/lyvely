import { IModule } from '../core';

export default (): IModule => {
  return {
    id: 'otp',
    i18n: {
      locale: (locale: string) => import(`./locales/${locale}.json`),
    },
  };
};

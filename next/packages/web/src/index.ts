import App from './App.vue';

import './styles/index.css';

export { App };
export * from './accessibility';
export * from './app-config';
export * from './auth';
export * from './calendar';
export * from './common';
export * from './content';
export * from './core';
export * from './help';
export * from './i18n';
export * from './live';
export * from './messages';
export * from './notifications';
export * from './workspaces';
export * from './stream';
export * from './system-messages';
export * from './tags';
export * from './ui';
export * from './otp';
export * from './user-account';
export * from './user-invitations';
export * from './user-registration';
export * from './users';
export * from './lyvely.router';
export * from './core.modules';
export * from './lyvely-web.app';
export * from '@lyvely/legacy-interface';
// Until the legacy package is gone, its own `v2` bridge would clash with the web app's client.
export { v2, v2RpcUrl } from './core';

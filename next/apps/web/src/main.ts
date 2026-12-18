import 'reflect-metadata';
import './tailwind.css';
import { LyvelyWebApp } from '@lyvely/web';
import { legalModule } from '@lyvely/legal/web';
import { milestonesModule } from '@lyvely/milestones/web';
import { tasksModule } from '@lyvely/tasks/web';
import { habitsModule } from '@lyvely/habits/web';
import { journalsModule } from '@lyvely/journals/web';
import { analyticsModule } from '@lyvely/analytics/web';

new LyvelyWebApp({
  modules: [
    legalModule(),
    milestonesModule(),
    tasksModule(),
    habitsModule(),
    journalsModule(),
    analyticsModule(),
  ],
  baseUrl: window.location.origin,
  apiUrl: import.meta.env.VITE_APP_API_URL || `${window.location.origin}/rpc`,
  env: import.meta.env.DEV ? 'development' : 'production',
})
  .init('#app')
  .catch((err) => console.error(err));

import { createLyvelyServer, type LyvelyServerOptions } from '@lyvely/core/server';
import { legalModule } from '@lyvely/legal/server';
import { messagesModule } from '@lyvely/messages/server';
import { milestonesModule } from '@lyvely/milestones/server';
import { tasksModule } from '@lyvely/tasks/server';
import { timeSeriesModule } from '@lyvely/time-series/server';
import { habitsModule } from '@lyvely/habits/server';
import { journalsModule } from '@lyvely/journals/server';
import { analyticsModule } from '@lyvely/analytics/server';

/** The Lyvely distribution: core plus the modules maintained in this repository. */
export function createApp(options: Omit<LyvelyServerOptions<[]>, 'modules'> = {}) {
  return createLyvelyServer({
    modules: [
      messagesModule,
      legalModule,
      milestonesModule,
      tasksModule,
      timeSeriesModule,
      habitsModule,
      journalsModule,
      analyticsModule,
    ],
    ...options,
  });
}

/** Import as a type in clients to get typed procedures of the whole distribution. */
export type AppRouter = ReturnType<typeof createApp>['router'];

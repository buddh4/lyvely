import { createLyvelyServer, type Database, type LyvelyConfig, type PolicyOverride } from '@lyvely-next/core/server';
import { messagesModule } from '@lyvely-next/messages/server';
import { pollsModule } from './modules/polls/server';

export interface ProjectOptions {
  database: string | Database;
  config: LyvelyConfig;
  policies?: PolicyOverride[];
}

/** This project: core, the published Messages module and its own Polls module. */
export function createProject(options: ProjectOptions) {
  return createLyvelyServer({ modules: [messagesModule, pollsModule], ...options });
}

export type ProjectRouter = ReturnType<typeof createProject>['router'];

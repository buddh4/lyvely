import { z } from 'zod';

/** Whether content is done once for the whole workspace, or by each member on their own, e.g. a task. */
export enum UserStrategy {
  Shared = 0,
  PerUser = 1,
}

export const UserStrategyInput = z.enum(UserStrategy);

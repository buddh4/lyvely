import { UserStrategy } from '@lyvely/core/shared';
import { ISelectOptions } from '@lyvely/ui';

export function getUserStrategyOptions(): ISelectOptions {
  return [
    { value: `${UserStrategy.Shared}`, label: `common.user-strategy.shared` },
    { value: `${UserStrategy.PerUser}`, label: `common.user-strategy.per-user` },
  ];
}

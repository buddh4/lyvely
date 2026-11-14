import { v2 } from '@lyvely/web';
import { ANALYTICS_MODULE_ID } from '../shared';
import type { analyticsModule } from '../server';

export const useAnalyticsClient = () => v2().module<typeof analyticsModule>(ANALYTICS_MODULE_ID);

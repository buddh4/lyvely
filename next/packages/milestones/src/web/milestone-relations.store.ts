import { effectScope, ref, watch } from 'vue';
import { defineStore, storeToRefs } from 'pinia';
import { formatDate } from '@lyvely/dates';
import { useLiveEntities, useLiveStore, useWorkspaceStore } from '@lyvely/web';
import { useCalendarPlanStore } from '@lyvely/calendar-plan/web';
import { MILESTONES_MODULE_ID, type MilestoneRelation } from '../shared';
import { useMilestonesClient } from './milestones.store';

/** Content related to the milestones of the active workspace, with its progress on the plan's date. */
export const useMilestoneRelationsStore = defineStore('milestone-relations', () => {
  const client = useMilestonesClient();
  const { workspace } = storeToRefs(useWorkspaceStore());
  const { date } = storeToRefs(useCalendarPlanStore());
  const relations = ref<MilestoneRelation[]>([]);
  let reloadTimeout: ReturnType<typeof setTimeout> | undefined;

  async function loadRelations() {
    const wid = workspace.value?.id;
    if (!wid) return;
    relations.value = await client.relations({ wid, date: formatDate(date.value) });
  }

  /** Changes often come in bursts, e.g. a drag in the plan; reload once they settled. */
  function scheduleReload() {
    clearTimeout(reloadTimeout);
    reloadTimeout = setTimeout(() => void loadRelations().catch(console.error), 300);
  }

  /** Reloads when relations, related content or the date change, until the returned function is called. */
  function startWatch() {
    const scope = effectScope();
    scope.run(() => {
      watch([date, () => workspace.value?.id], scheduleReload);
      useLiveEntities(
        () => ({
          entity: 'content',
          scope: 'workspace',
          params: { wid: workspace.value?.id ?? '' },
          snapshot: false,
        }),
        (change) => {
          if (change.type === 'resync') return scheduleReload();
          const cid = change.type === 'remove' ? change.id : change.model.id;
          if (relations.value.some((relation) => relation.cid === cid)) scheduleReload();
        }
      );
    });
    useLiveStore().on(MILESTONES_MODULE_ID, 'relationChanged', scheduleReload);
    return () => {
      scope.stop();
      clearTimeout(reloadTimeout);
      useLiveStore().off(MILESTONES_MODULE_ID, 'relationChanged', scheduleReload);
    };
  }

  /** Related content of a milestone; content with progress first, least progress first. */
  function getRelations(mid: string): MilestoneRelation[] {
    return relations.value
      .filter((relation) => relation.mid === mid)
      .sort((a, b) => (a.progress ?? Infinity) - (b.progress ?? Infinity));
  }

  /** The average progress of the related content that has progress. */
  function getProgress(mid: string): number | undefined {
    const progresses = getRelations(mid)
      .map((relation) => relation.progress)
      .filter((progress) => progress !== undefined);
    return progresses.length
      ? progresses.reduce((sum, progress) => sum + progress, 0) / progresses.length
      : undefined;
  }

  return { relations, loadRelations, startWatch, getRelations, getProgress };
});

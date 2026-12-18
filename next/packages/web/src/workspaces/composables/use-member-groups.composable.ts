import { computed } from 'vue';
import { useLiveEntities } from '../../live/composables/use-live-entities';
import { useWorkspaceStore } from '../stores/workspace.store';

export interface MemberGroup {
  id: string;
  name: string;
  description: string | null;
  /** Ids of the members' users. */
  uids: string[];
}

/** The member groups of the active workspace with their members, by name, kept up to date by live sync. */
export function useMemberGroups() {
  const workspaceStore = useWorkspaceStore();
  const params = () => ({ wid: workspaceStore.workspace!.id });
  const groups = useLiveEntities(() => ({
    entity: 'member_groups',
    scope: 'workspace',
    params: params(),
  }));
  const members = useLiveEntities(() => ({
    entity: 'member_group_members',
    scope: 'workspace',
    params: params(),
  }));

  return {
    groups: computed<MemberGroup[]>(() =>
      [...groups.entities.value]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((group) => ({
          id: group.id,
          name: group.name,
          description: group.description,
          uids: members.entities.value
            .filter((member) => member.groupId === group.id)
            .map((member) => member.uid),
        }))
    ),
    ready: computed(() => groups.ready.value && members.ready.value),
  };
}

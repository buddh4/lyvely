import { defineStore, storeToRefs } from 'pinia';
import { get } from 'lodash-es';
import { computed, ref, watch } from 'vue';
import { LocationQueryRaw } from 'vue-router';
import { hasRole, type WorkspaceRole } from '@lyvely/core/shared';
import { loadDateTimeLocale } from '@lyvely/dates';
import { loadingStatus, localStorageManager, Status, useStatus, useEventBus, v2 } from '../../core';
import { usePageStore } from '../../ui';
import { useI18nStore } from '../../i18n';
import { workspaceRoute } from '../routes/workspace-route.helper';
import { useAuthStore } from '../../auth';
import type {
  ActiveWorkspace,
  Tag,
  UserInfo,
  Workspace,
  WorkspaceMember,
} from '../workspace.types';
import { useLiveSyncStore } from '../../live/stores/live-sync.store';
import type { LiveEntitiesSubscription } from '../../live/live-sync';

const LATEST_WORKSPACE_HANDLE = 'latest_workspace_handle';
const LATEST_WORKSPACE_FEATURES = 'latest_workspace_features';
export const latestWorkspaceHandle = localStorageManager.getStoredValue(LATEST_WORKSPACE_HANDLE);
export const WORKSPACE_CHANGE_EVENT = 'workspace.store.change';

export type WorkspaceStoreEvents = {
  [WORKSPACE_CHANGE_EVENT]: [ActiveWorkspace, ActiveWorkspace | null];
};

/** Loads the members and tags most views need next to the workspace itself. */
async function withRelations(workspace: Workspace): Promise<ActiveWorkspace> {
  const [members, tags] = await Promise.all([
    v2().core.workspaces.members({ wid: workspace.id }),
    v2().core.tags.list({ wid: workspace.id }),
  ]);
  return { ...workspace, members, tags };
}

/** The signed-in user's private workspace, else the first one they are a member of. */
async function findDefaultWorkspace(): Promise<Workspace> {
  const workspaces = await v2().core.workspaces.mine();
  const workspace = workspaces.find((w) => w.type === 'user' && !w.archived) ?? workspaces[0];
  if (!workspace) throw new Error('The user is a member of no workspace');
  return workspace;
}

export function toUserInfo(member: WorkspaceMember): UserInfo {
  return {
    displayName: member.displayName,
    guid: member.avatar?.guid ?? member.uid,
    avatar: member.avatar ?? undefined,
  };
}

export const useWorkspaceStore = defineStore('workspace', () => {
  const workspace = ref<ActiveWorkspace>();
  // Workspaces have no language of their own; dates follow the user's.
  const { locale } = storeToRefs(useI18nStore());
  const status = useStatus();
  const events = useEventBus<WorkspaceStoreEvents>();

  /** Suspend live updates and bypass the cached workspace until the next successful load. */
  const resetFlag = ref(false);

  function reset() {
    resetFlag.value = true;
  }

  async function loadWorkspaceById(wid: string): Promise<ActiveWorkspace> {
    if (!resetFlag.value && isCurrentWorkspaceId(wid)) return workspace.value!;

    const result = await loadingStatus(
      v2().core.workspaces.get({ wid }).then(withRelations),
      status
    );
    await setActiveWorkspace(result);
    resetFlag.value = false;
    return workspace.value!;
  }

  async function loadWorkspace(handle?: string | false): Promise<ActiveWorkspace> {
    if (handle === false) {
      handle = undefined;
    } else if (!resetFlag.value) {
      handle ??= latestWorkspaceHandle.getValue() || undefined;
      if (isCurrentWorkspaceHandle(handle)) return workspace.value!;
    }

    try {
      const loaded = await loadingStatus(
        (handle ? v2().core.workspaces.byHandle({ handle }) : findDefaultWorkspace()).then(
          withRelations
        ),
        status
      );
      await setActiveWorkspace(loaded);
      resetFlag.value = false;
    } catch (err: any) {
      // Probably an error with latestWorkspaceHandle e.g. workspace got deleted
      if (!resetFlag.value && handle && handle === latestWorkspaceHandle.getValue()) {
        return loadWorkspace(false);
      } else throw err;
    }

    return workspace.value!;
  }

  /** Why the viewer can no longer see the active workspace, e.g. `NOT_FOUND`, as live sync reported it. */
  const accessLost = ref<string>();
  /** Counts live updates of the active workspace, e.g. for settings screens to reload theirs. */
  const revision = ref(0);
  let live: { subscription: LiveEntitiesSubscription<'workspaces'>; stop: () => void } | undefined;

  /**
   * Keeps the active workspace live: changes of its settings and of the viewer's role and member groups replace the
   * loaded fields, members and tags stay.
   */
  watch(
    () => (resetFlag.value ? undefined : workspace.value?.id),
    (wid) => {
      live?.stop();
      live?.subscription.unsubscribe();
      live = undefined;
      accessLost.value = undefined;
      if (!wid) return;
      // Resolved here, not during setup: the live stores use this store themselves.
      const subscription = useLiveSyncStore().subscribe({
        entity: 'workspaces',
        scope: 'workspace',
        params: { wid },
      });
      const stop = watch(
        [() => subscription.entities.value[0], () => subscription.error.value],
        ([model, error]) => {
          const code = (error as { code?: string } | undefined)?.code;
          if (code && ['NOT_FOUND', 'FORBIDDEN', 'UNAUTHORIZED'].includes(code)) {
            accessLost.value = code;
          } else if (model && workspace.value?.id === model.id) {
            workspace.value = {
              ...workspace.value,
              ...(JSON.parse(JSON.stringify(model)) as Partial<Workspace>),
            };
            revision.value++;
          }
        },
        { deep: true }
      );
      live = { subscription, stop };
    }
  );

  function isCurrentWorkspaceHandle(handle?: string): boolean {
    return !!handle && workspace.value?.handle === handle;
  }

  function isCurrentWorkspaceId(id?: string): boolean {
    return !!id && workspace.value?.id === id;
  }

  function setActiveFeature(featureId: string) {
    if (!workspace.value) return;
    const storageValue = localStorageManager.getStoredValue(
      LATEST_WORKSPACE_FEATURES + workspace.value.id
    );
    const value = storageValue.getJson<string[]>([]).filter((feat) => feat !== featureId);
    value.push(featureId);
    storageValue.setJson(value.splice(0, 5));
  }

  function getLatestFeatures(): string[] {
    if (!workspace.value) return [];
    const storageValue = localStorageManager.getStoredValue(
      LATEST_WORKSPACE_FEATURES + workspace.value.id
    );
    return storageValue.getJson<string[]>([]);
  }

  async function setActiveWorkspace(activeWorkspace: ActiveWorkspace) {
    await loadDateTimeLocale(locale.value);

    const oldWorkspace = workspace.value;
    const sentUpdateEvent = !isCurrentWorkspaceHandle(activeWorkspace.handle);

    workspace.value = activeWorkspace;
    latestWorkspaceHandle.setValue(activeWorkspace.handle);

    if (sentUpdateEvent) {
      events.emit(WORKSPACE_CHANGE_EVENT, [activeWorkspace, oldWorkspace || null]);
    }

    status.setStatus(Status.SUCCESS);
  }

  /** Applies changes of the workspace itself, e.g. after editing its settings, keeping members and tags. */
  function updateWorkspace(changed: Workspace) {
    if (workspace.value?.id !== changed.id) return;
    workspace.value = { ...workspace.value, ...changed };
  }

  function onSwitchWorkspace(
    handler: (workspace: ActiveWorkspace, oldWorkspace?: ActiveWorkspace) => void
  ) {
    watch(workspace, (newWorkspace, oldWorkspace) => {
      if (newWorkspace && newWorkspace?.id !== oldWorkspace?.id) {
        handler(newWorkspace, oldWorkspace);
      }
    });
  }

  function updateScore(value: number) {
    if (workspace.value) {
      workspace.value.score = value;
    }
  }

  function updateTags(tags: Tag[]) {
    if (!workspace.value) {
      console.warn('Called updateTags for non existing workspace');
      return;
    }

    tags.forEach((tag) => {
      const index = workspace.value!.tags.findIndex((workspaceTag) => workspaceTag.id === tag.id);
      if (index >= 0) {
        workspace.value!.tags[index] = tag;
      } else {
        workspace.value!.tags.push(tag);
      }
    });
  }

  function getTags(): Tag[] {
    return workspace.value?.tags || [];
  }

  function getTagsByName(name: string): Tag | undefined {
    return workspace.value?.tags.find((tag) => tag.name === name);
  }

  /** Replaces the tags of the active workspace with the server's. */
  async function reloadTags() {
    if (!workspace.value) return;
    workspace.value.tags = await v2().core.tags.list({ wid: workspace.value.id });
  }

  function tagIdsToNames(ids?: string[]) {
    if (!ids?.length) return [];

    return getTags()
      .filter((tag) => ids.includes(tag.id))
      .map((tag) => tag.name);
  }

  /** Replaces the members of the active workspace with the server's, e.g. after a membership changed. */
  async function reloadMembers() {
    if (!workspace.value) return;
    workspace.value.members = await v2().core.workspaces.members({ wid: workspace.value.id });
  }

  /** The signed-in user's membership in the active workspace. */
  const membership = computed(() => {
    const uid = useAuthStore().user?.id;
    return workspace.value?.members.find((member) => member.uid === uid);
  });

  function isMember() {
    return !!membership.value;
  }

  function isOwner() {
    return verifyRoleLevel('owner');
  }

  /** Whether the viewer has at least the privileges of `role` in the active workspace. */
  function verifyRoleLevel(role: WorkspaceRole) {
    if (!workspace.value) return false;
    return hasRole(workspace.value.role, role);
  }

  function hasPermission(permission: string | { id: string }) {
    const id = typeof permission === 'string' ? permission : permission.id;
    return !!workspace.value?.permissions.includes(id);
  }

  function getUserRole(): WorkspaceRole {
    return workspace.value?.role ?? (useAuthStore().user ? 'user' : 'visitor');
  }

  /** How a member appears in the active workspace, or `undefined` for users who aren't members (anymore). */
  function getMemberUserInfo(uid: string): UserInfo | undefined {
    const member = workspace.value?.members.find((m) => m.uid === uid);
    return member && toUserInfo(member);
  }

  function setPageTitle(title: Array<string> | string) {
    title = Array.isArray(title) ? title : [title];

    if (workspace.value) {
      title.push(workspace.value.name);
    }

    usePageStore().setTitle(title);
  }

  /** A workspace setting by its path, e.g. `calendar.weekStart`. */
  function getSetting<TResult = any>(key: string, defaultValue: TResult): TResult;
  function getSetting<TResult = any>(key: string, defaultValue?: undefined): TResult | undefined;
  function getSetting<TResult = any>(key: string, defaultValue?: TResult): TResult | undefined {
    return get({ calendar: workspace.value?.calendar }, key, defaultValue) as TResult | undefined;
  }

  /**
   * Builds a route to the given route name and handle.
   * If no route name is provided the resulting route navigates to the home of the workspace.
   * If no handle is provided this function uses the currently active workspace.
   * If no workspace is active, a route to the default workspace is returned.
   * @param name
   * @param handle
   * @param query
   */
  function getRoute(name?: string | null, handle?: string, query?: LocationQueryRaw) {
    return workspaceRoute(name || getWorkspaceHome(), handle || workspace.value?.handle, query);
  }

  /**
   * Returns the route name of the initial workspace route.
   * This may be configurable in the future.
   */
  function getWorkspaceHome() {
    return 'stream';
  }

  const isMultiUserWorkspace = computed(() => workspace.value?.type === 'group');

  return {
    workspace,
    locale,
    membership,
    loadWorkspace,
    getSetting,
    loadWorkspaceById,
    updateWorkspace,
    updateScore,
    getTags,
    getTagsByName,
    updateTags,
    tagIdsToNames,
    reloadTags,
    reloadMembers,
    setPageTitle,
    getMemberUserInfo,
    getRoute,
    isMultiUserWorkspace,
    onSwitchWorkspace,
    getUserRole,
    setActiveFeature,
    getLatestFeatures,
    isMember,
    isOwner,
    verifyRoleLevel,
    hasPermission,
    reset,
    accessLost,
    revision,
    ...status,
  };
});

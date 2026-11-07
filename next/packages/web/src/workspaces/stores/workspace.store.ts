import { defineStore } from 'pinia';
import { loadingStatus, localStorageManager, Status, useStatus, useEventBus } from '../../core';
import {
  DocumentNotFoundException,
  isMultiUserProfile as _isMultiUserWorkspace,
  ProfileRelationDetailsModel,
  ProfileRelationRole,
  ProfileRelationUserInfoModel,
  ProfileWithRelationsModel,
  TagModel,
  useProfileRelationInfosClient,
  useProfilesClient,
  verifyProfileRoleLevel,
  useProfileTagsClient,
} from '@lyvely/legacy-interface';
import { computed, ref, watch } from 'vue';
import { usePageStore } from '../../ui';
import { findByPath } from '@lyvely/legacy-common';
import { workspaceRoute } from '../routes/workspace-route.helper';
import { LocationQueryRaw } from 'vue-router';
import { useAuthStore } from '../../auth';
import { loadDateTimeLocale } from '@lyvely/dates';

const LATEST_WORKSPACE_HANDLE = 'latest_workspace_handle';
const LATEST_WORKSPACE_FEATURES = 'latest_workspace_features';
export const latestWorkspaceHandle = localStorageManager.getStoredValue(LATEST_WORKSPACE_HANDLE);
export const WORKSPACE_CHANGE_EVENT = 'workspace.store.change';

export type WorkspaceStoreEvents = {
  [WORKSPACE_CHANGE_EVENT]: [ProfileWithRelationsModel, ProfileWithRelationsModel | null];
};

export const useWorkspaceStore = defineStore('workspace', () => {
  const workspace = ref<ProfileWithRelationsModel>();
  const locale = computed(() => workspace.value?.locale);
  const status = useStatus();
  const workspaceClient = useProfilesClient();
  const events = useEventBus<WorkspaceStoreEvents>();

  /** If set to true, the next workspace path will fall back to the default workspace. **/
  const resetFlag = ref(false);

  function reset() {
    resetFlag.value = true;
  }

  async function loadWorkspaceById(pid: string): Promise<ProfileWithRelationsModel> {
    status.setStatus(Status.LOADING);
    if (!resetFlag.value && isCurrentWorkspaceId(pid)) return Promise.resolve(workspace.value!);

    const result = await loadingStatus(workspaceClient.getProfileById(pid), status);

    if (!result) throw new DocumentNotFoundException();

    await setActiveWorkspace(result);
    status.setStatus(Status.SUCCESS);

    resetFlag.value = false;
    return workspace.value!;
  }

  async function loadWorkspace(handle?: string | false): Promise<ProfileWithRelationsModel> {
    if (handle !== false && !resetFlag.value) {
      handle ??= latestWorkspaceHandle.getValue() || undefined;
    } else {
      handle = undefined;
    }

    if (isCurrentWorkspaceHandle(handle)) return Promise.resolve(workspace.value!);

    try {
      const loadedWorkspace = await loadingStatus(
        handle ? workspaceClient.getProfileByHandle(handle) : workspaceClient.getDefaultProfile(),
        status
      );
      await setActiveWorkspace(loadedWorkspace);
      resetFlag.value = false;
    } catch (err: any) {
      // Probably an error with latestWorkspaceHandle e.g. workspace got deleted
      if (handle && handle === latestWorkspaceHandle.getValue()) return loadWorkspace(false);
      else throw err;
    }

    if (!workspace.value) throw new DocumentNotFoundException();

    return workspace.value;
  }

  function isCurrentWorkspaceHandle(handle?: string): boolean {
    return !!handle && workspace.value?.handle === handle;
  }

  function isCurrentWorkspaceId(id?: string): boolean {
    return !!id && workspace.value?.id === id;
  }

  function setActiveFeature(featureId: string) {
    if (!this.workspace.value) return;
    const storageValue = localStorageManager.getStoredValue(
      LATEST_WORKSPACE_FEATURES + this.workspace.value.id
    );
    const value = storageValue.getJson<string[]>([]).filter((feat) => feat !== featureId);
    value.push(featureId);
    storageValue.setJson(value.splice(0, 5));
  }

  function getLatestFeatures(): string[] {
    if (!this.workspace.value) return [];
    const storageValue = localStorageManager.getStoredValue(
      LATEST_WORKSPACE_FEATURES + this.workspace.value.id
    );
    return storageValue.getJson<string[]>([]);
  }

  async function setActiveWorkspace(activeWorkspace: ProfileWithRelationsModel) {
    await loadDateTimeLocale(activeWorkspace.locale);

    const oldWorkspace = workspace.value;
    const sentUpdateEvent = !isCurrentWorkspaceHandle(activeWorkspace.handle);

    workspace.value = activeWorkspace;
    latestWorkspaceHandle.setValue(activeWorkspace.handle);

    if (sentUpdateEvent) events.emit(WORKSPACE_CHANGE_EVENT, [activeWorkspace, oldWorkspace || null]);

    status.setStatus(Status.SUCCESS);
  }

  function onSwitchWorkspace(
    handler: (workspace: ProfileWithRelationsModel, oldWorkspace?: ProfileWithRelationsModel) => void
  ) {
    watch(workspace, (newWorkspace, oldWorkspace) => {
      if (newWorkspace && newWorkspace?.id !== oldWorkspace?.id) handler(newWorkspace, oldWorkspace);
    });
  }

  function updateScore(value: number) {
    if (workspace.value) {
      workspace.value.score = value;
    }
  }

  function updateTags(tags: TagModel[]) {
    if (!workspace.value) {
      console.warn('Called updateTags for non existing workspace');
      return;
    }

    tags.forEach((tag) => {
      const index = workspace.value!.tags.findIndex((workspaceTag) => workspaceTag.id === tag.id);
      if (index !== undefined && index >= 0) {
        workspace.value!.tags[index] = tag;
      } else {
        workspace.value!.tags.push(tag);
      }
    });
  }

  function getTags(): Array<TagModel> {
    return workspace?.value?.tags || [];
  }

  function getTagsByName(name: string): TagModel | undefined {
    return workspace?.value?.tags?.find((tag) => tag.name === name);
  }

  /** Replaces the tags of the active workspace with the server's. */
  async function reloadTags() {
    if (!workspace.value) return;
    workspace.value.tags = await useProfileTagsClient().list();
  }

  function tagIdsToNames(ids?: string[]) {
    if (!ids?.length) return [];

    return getTags()
      .filter((tag) => ids.includes(tag.id))
      .map((tag) => tag.name);
  }

  function isMember() {
    if (!workspace.value) return false;
    return !!workspace.value.getMembership();
  }

  function isOwner() {
    return verifyRoleLevel(ProfileRelationRole.Owner);
  }

  function verifyRoleLevel(role: ProfileRelationRole) {
    if (!workspace.value) return false;
    return verifyProfileRoleLevel(workspace.value.role, role);
  }

  function getUserRole() {
    const { user } = useAuthStore();
    return workspace.value?.role || user ? ProfileRelationRole.User : ProfileRelationRole.Visitor;
  }

  function getMemberUserInfo(uid: string): ProfileRelationUserInfoModel | undefined {
    const relation = workspace.value?.profileRelations.find((realtion) => realtion.uid === uid);
    return relation?.userInfo;
  }

  async function getUserInfo(uid: string): Promise<ProfileRelationUserInfoModel | null> {
    try {
      const userInfo = getMemberUserInfo(uid);
      return userInfo
        ? userInfo
        : await useProfileRelationInfosClient().getProfileRelationUserInfo(workspace.value!.id, uid);
    } catch (e) {
      console.error(e);
      return null;
    }
  }

  function setUserRelations(relations: ProfileRelationDetailsModel[], role: ProfileRelationRole) {
    if (!workspace.value) return;
    workspace.value.userRelations = relations;
    workspace.value.role = role;
  }

  function setPageTitle(title: Array<string> | string) {
    title = Array.isArray(title) ? title : [title];

    if (workspace.value) {
      title.push(workspace.value.name);
    }

    usePageStore().setTitle(title);
  }

  function getSetting<TResult = any>(key: string, defaultValue: TResult): TResult;
  function getSetting<TResult = any>(key: string, defaultValue?: undefined): TResult | undefined;
  function getSetting<TResult = any>(key: string, defaultValue?: TResult): TResult | undefined {
    return findByPath(workspace.value?.settings, key, { defaultValue });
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

  const isMultiUserProfile = computed(() => workspace.value && _isMultiUserWorkspace(workspace.value));

  return {
    workspace,
    locale,
    loadWorkspace,
    getSetting,
    loadWorkspaceById,
    updateScore,
    getTags,
    getTagsByName,
    updateTags,
    tagIdsToNames,
    reloadTags,
    getUserInfo,
    setPageTitle,
    getMemberUserInfo,
    getRoute,
    isMultiUserProfile,
    onSwitchWorkspace,
    getUserRole,
    setActiveFeature,
    getLatestFeatures,
    setUserRelations,
    isMember,
    isOwner,
    verifyRoleLevel,
    reset,
    ...status,
  };
});

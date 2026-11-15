import type { LyvelyClient } from '@lyvely/core/client';

type WorkspacesClient = LyvelyClient['core']['workspaces'];

/** A workspace as the viewer sees it, with their role, enabled features and granted permissions. */
export type Workspace = Awaited<ReturnType<WorkspacesClient['get']>>;

export type WorkspaceMember = Awaited<ReturnType<WorkspacesClient['members']>>[number];

export type Tag = Awaited<ReturnType<LyvelyClient['core']['tags']['list']>>[number];

/** The workspace the viewer is in, with what most views need of it loaded alongside. */
export type ActiveWorkspace = Workspace & { members: WorkspaceMember[]; tags: Tag[] };

/** How a user appears in the active workspace. */
export interface UserInfo {
  displayName: string;
  /** Id the avatar is served by, see `ly-avatar`. */
  guid: string;
  avatar?: { guid: string; timestamp: number };
}

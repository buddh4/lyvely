import { workspaceIdRoute } from '@/workspaces';

export function contentRoute(wid: string, cid: string) {
  return workspaceIdRoute(wid, { path: `/stream/${cid}` });
}

export function toContentDetails({ id, wid }: { id: string; wid: string }) {
  return contentRoute(wid, id);
}

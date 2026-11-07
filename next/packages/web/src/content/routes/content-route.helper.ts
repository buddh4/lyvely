import { profileIdRoute } from '../../profiles/routes/profile-route.helper';

export function contentRoute(wid: string, cid: string) {
  return profileIdRoute(wid, { path: `/stream/${cid}` });
}

export function toContentDetails({ id, wid }: { id: string; wid: string }) {
  return contentRoute(wid, id);
}

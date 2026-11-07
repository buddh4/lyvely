import { RouteLocationRaw, LocationQueryRaw, RouteLocation } from 'vue-router';
import { UrlRoute } from '@lyvely/legacy-interface';
import { isNotNil } from '@lyvely/legacy-common';
export function workspaceRoot() {
  return '/p';
}

export function workspaceIdPath(pid: string, name?: string): string {
  return name ? `/pid/${pid}/${name}` : `/pid/${pid}`;
}

export function workspaceIdRoute(
  pid: string,
  options?: { viewName?: string; path?: string },
  query: LocationQueryRaw = {}
): RouteLocationRaw {
  if (options?.path) {
    query.path = options.path;
  }
  return { path: workspaceIdPath(pid, options?.viewName), query };
}

export function workspacePathRoute(
  handle = ':handle',
  path = '/',
  query: LocationQueryRaw = {}
): RouteLocationRaw {
  return { path: workspacePath(path, handle), query };
}

export function workspaceRoute(
  name: string,
  handle = ':handle',
  query?: LocationQueryRaw
): RouteLocationRaw {
  return { name, params: { handle }, query };
}

export function workspacePath(subPath?: string, handle = ':handle'): string {
  const workspacePath = `/p/${handle}`;
  if (!subPath) return workspacePath;

  if (subPath.charAt(0) !== '/') {
    subPath = '/' + subPath;
  }

  return workspacePath + subPath;
}

export function isWorkspaceRoute(route: RouteLocation): boolean {
  return isNotNil(route.params.handle) || isNotNil(route.params.pid);
}

export function urlRoute(route: UrlRoute): RouteLocationRaw {
  const { path, query, pid } = route;
  return pid ? workspaceIdRoute(pid, { path }, query) : { path, query };
}

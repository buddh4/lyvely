import { useWorkspaceStore } from '../stores';
import { workspacePathRoute } from '../routes/workspace-route.helper';
import {
  NavigationGuardNext,
  RouteLocation,
  type RouteLocationNormalizedLoaded,
  type Router,
} from 'vue-router';
import { watch } from 'vue';
import { hasRole } from '@lyvely/core/shared';
import { PATH_LOGOUT } from '../../auth';
import { PATH_403, PATH_404, PATH_500 } from '../../ui';
import { isNil } from 'lodash-es';
import { useWorkspaceFeatures } from '../composables';
import { isRpcError } from '../../core';

/** Which requirement of a route's `role`, `permission` and `feature` meta the active workspace doesn't meet. */
export function missingRequirement(
  route: RouteLocation
): 'role' | 'permission' | 'feature' | undefined {
  const store = useWorkspaceStore();
  if (!isNil(route.meta.role) && !hasRole(store.workspace!.role, route.meta.role)) return 'role';
  if (!isNil(route.meta.permission) && !store.hasPermission(route.meta.permission)) {
    return 'permission';
  }
  if (!isNil(route.meta.feature) && !useWorkspaceFeatures(route.meta.feature).isEnabled.value) {
    return 'feature';
  }
  return undefined;
}

/**
 * Checks the open page again when live sync changes the active workspace: if the viewer lost what the page requires,
 * the route is navigated to again, so `loadWorkspaceGuard` redirects. If they lost the workspace itself, they are
 * sent to the error page and the next page loads a workspace anew.
 */
export function watchWorkspaceAccess(router: Router) {
  const store = useWorkspaceStore();
  watch(
    () => [store.revision, store.accessLost],
    () => {
      const route: RouteLocationNormalizedLoaded = router.currentRoute.value;
      if (route.meta.isPublic || !store.workspace) return;
      if (store.accessLost) {
        const target =
          store.accessLost === 'UNAUTHORIZED'
            ? PATH_LOGOUT
            : store.accessLost === 'FORBIDDEN'
              ? PATH_403
              : PATH_404;
        store.reset();
        void router.replace(target);
      } else if (missingRequirement(route)) {
        void router.replace({
          path: route.path,
          query: route.query,
          hash: route.hash,
          force: true,
        });
      }
    }
  );
}

export const ifIsMultiUserWorkspace = async (
  to: RouteLocation,
  from: RouteLocation,
  next: NavigationGuardNext
) => {
  if (!useWorkspaceStore().isMultiUserWorkspace) {
    // TODO: Maybe use a workspace internal 404 page here
    next('404');
    return;
  }

  next();
};

/**
 * Loads a workspace based on the route parameters, either by pid or handle or the default workspace unless
 * the route is marked with the `isPublic` meta flag.
 *
 * If we receive a UnauthorizedServiceException this guard redirects to the login page.
 * In case of other errors we redirect to error specific error pages.
 *
 * Note: We require a workspace to be loaded in most cases, even for non workspace routes like account, since the
 * workspace layout will still be active in such cases. Currently, only public routes marked with `isPublic` do not
 * require a workspace to be loaded.
 *
 * @param {RouteLocation} to – The target route that the user is navigating to.
 * @param {RouteLocation} from – The current route that the user is navigating from.
 * @param {NavigationGuardNext} next – The next middleware function to invoke.
 * @returns {Promise<void>} – A Promise that resolves when the workspace information is loaded.
 */
export const loadWorkspaceGuard = async (
  to: RouteLocation,
  from: RouteLocation,
  next: NavigationGuardNext
) => {
  // Ignore routes not related to workspaces
  if (to.meta?.isPublic) return next();

  try {
    // Load workspace by id or handle
    if (to.params.pid) {
      await loadWorkspaceById(to, from, next);
    } else {
      await loadWorkspaceByHandle(to, from, next);
    }

    const missing = missingRequirement(to);
    if (missing === 'role' || missing === 'permission') {
      return next(PATH_403);
    }

    // TODO: In some cases we may rather want to redirect to 403 or 404, but we currently need this for workspace context changes
    if (missing === 'feature') {
      useWorkspaceStore().setActiveFeature(to.meta.feature!);
      return next(useWorkspaceStore().getRoute());
    }
  } catch (e) {
    if (isRpcError(e, 'UNAUTHORIZED')) next(PATH_LOGOUT);
    else if (isRpcError(e, 'NOT_FOUND')) next(PATH_404);
    else if (isRpcError(e, 'FORBIDDEN')) next(PATH_403);
    else next(PATH_500);
  }
};

/**
 * Load workspace by handle.
 *
 * @param {RouteLocation} to - The target route location.
 * @param {RouteLocation} from - The source route location.
 * @param {NavigationGuardNext} next - The next navigation hook.
 * @returns {Promise<void>} - A Promise that resolves when the workspace is loaded.
 */
const loadWorkspaceByHandle = async (
  to: RouteLocation,
  from: RouteLocation,
  next: NavigationGuardNext
) => {
  const workspaceStore = useWorkspaceStore();
  const workspace = workspaceStore.workspace;

  // Used for example when navigating from account settings to a workspace view
  if (/^\/p\/:handle\/.*$/.test(to.path) && workspace) {
    const path = `/p/${workspace.handle}` + to.path.substring(10, to.path.length);
    return next(path);
  }

  if ((!to.params.handle && to.path === '/') || to.params.handle === ':handle') {
    const workspace = await workspaceStore.loadWorkspace();
    const { help } = to.query;
    return next(workspaceStore.getRoute(null, workspace.handle, { help }));
  }

  const handle: string | undefined =
    typeof to.params.handle === 'string' ? to.params.handle : undefined;
  await workspaceStore.loadWorkspace(handle);

  // We need this e.g. for non workspace routes otherwise we get a missing required parameter error by the router.
  to.params['handle'] = handle || ':handle';
  next();
};

/**
 * This is used for workspace id path navigations like /pid/:pid?view=ViewName.
 * This is mainly used if the caller does not know the handle of the workspace and don't want to manually load the workspace,
 * e.g. in notifications or navigating from workspace relations.
 *
 * @param to
 * @param from
 * @param next
 */
const loadWorkspaceById = async (
  to: RouteLocation,
  from: RouteLocation,
  next: NavigationGuardNext
) => {
  const workspaceStore = useWorkspaceStore();
  const workspace = await workspaceStore.loadWorkspaceById(to.params.pid as string);
  if (!workspace) throw new Error('Workspace could not be loaded');

  const query = { ...to.query };
  const path = query.path;
  delete query['path'];

  /**
   * TODO: check if feature is enabled on target workspace + better default feature handling
   * Feature restrictions should probably be defined as route meta
   */
  if (typeof to.params.view === 'string' && to.params.view.length) {
    next(workspaceStore.getRoute(to.params.view, workspace.handle, query));
  } else if (typeof path === 'string') {
    next(workspacePathRoute(workspace.handle, path));
  } else {
    next(workspaceStore.getRoute(null, workspace.handle, query));
  }
};

export const toWorkspaceHome = async (
  to: RouteLocation,
  from: RouteLocation,
  next: NavigationGuardNext
) => {
  next(useWorkspaceStore().getRoute());
};

export const setWorkspacePageTitleGuard = (to: RouteLocation): void => {
  if (to.meta?.title) useWorkspaceStore().setPageTitle(to.meta?.title());
};

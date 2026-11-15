import { useAuthStore } from '../stores';
import { NavigationGuardWithThis, NavigationGuardNext, RouteLocation } from 'vue-router';
import { PATH_LOGIN, PATH_LOGOUT } from '../auth.constants';
import { PATH_500 } from '../../ui';
import { isRpcError } from '../../core';

export const authGuard: NavigationGuardWithThis<undefined> = async (to, from, next) => {
  const authStore = useAuthStore();

  // Pending logout required. The logout route itself retries it.
  if (authStore.hasLogoutToken() && to.path !== PATH_LOGOUT) return next(PATH_LOGOUT);

  // Always grant access to publicly accessible routes.
  if (to.meta?.isPublic) return next();

  // Visitors may only browse if the platform allows it; the workspace guards check which workspaces they may see.
  if (!authStore.isAuthenticated) {
    if (to.params.handle && to.path === '/') return next(PATH_LOGIN);
    return authStore.isVisitorModeEnabled() ? next() : next(PATH_LOGIN);
  }

  try {
    // Make sure out current user data is loaded e.g. on first load or manual reload.
    if (!authStore.user) {
      await authStore.loadUser();
    }
    next();
  } catch (err) {
    // The session expired.
    if (isRpcError(err, 'UNAUTHORIZED')) {
      await authStore.logout();
    } else {
      next(PATH_500);
    }
  }
};

export const ifNotAuthenticated = (
  to: RouteLocation,
  from: RouteLocation,
  next: NavigationGuardNext
): void => {
  if (!useAuthStore().isAuthenticated) {
    next();
    return;
  }
  next('/');
};

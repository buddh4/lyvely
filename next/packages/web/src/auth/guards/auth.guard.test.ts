import { beforeEach, expect, it, vi } from 'vitest';
import { PATH_LOGIN, PATH_LOGOUT } from '../auth.constants';
import { authGuard } from './auth.guard';

const auth = vi.hoisted(() => ({
  hasLogoutToken: (): boolean => true,
  isAuthenticated: false,
  isVisitorModeEnabled: (): boolean => false,
}));

vi.mock('../stores', () => ({ useAuthStore: () => auth }));
vi.mock('../../ui', () => ({ PATH_500: '/500' }));
vi.mock('../../core', () => ({ isRpcError: () => false }));

const next = vi.fn();
beforeEach(() => {
  next.mockClear();
  auth.hasLogoutToken = () => true;
  auth.isVisitorModeEnabled = () => false;
});

it('redirects to the logout route while a logout is pending', async () => {
  await authGuard.call(undefined, { path: '/stream', meta: {} } as any, {} as any, next);
  expect(next).toHaveBeenCalledExactlyOnceWith(PATH_LOGOUT);
});

it('lets the logout route retry a pending logout', async () => {
  await authGuard.call(
    undefined,
    { path: PATH_LOGOUT, meta: { isPublic: true } } as any,
    {} as any,
    next
  );
  expect(next).toHaveBeenCalledExactlyOnceWith();
});

it('sends visitors to the login unless visitor access is enabled', async () => {
  auth.hasLogoutToken = () => false;
  const to = { path: '/w/alice/stream', params: { handle: 'alice' }, meta: {} } as any;

  await authGuard.call(undefined, to, {} as any, next);
  expect(next).toHaveBeenLastCalledWith(PATH_LOGIN);

  auth.isVisitorModeEnabled = () => true;
  await authGuard.call(undefined, to, {} as any, next);
  expect(next).toHaveBeenLastCalledWith();
});

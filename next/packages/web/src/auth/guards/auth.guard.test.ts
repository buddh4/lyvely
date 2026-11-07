import { beforeEach, expect, it, vi } from 'vitest';
import { PATH_LOGOUT } from '../auth.constants';
import { authGuard } from './auth.guard';

const auth = vi.hoisted(() => ({ hasLogoutToken: () => true, isAwaitingEmailVerification: () => false }));

vi.mock('../stores', () => ({ useAuthStore: () => auth }));
vi.mock('../../user-registration', () => ({ PATH_VERIFY_EMAIL: '/verify-email' }));
vi.mock('../../ui', () => ({ PATH_403: '/403', PATH_500: '/500' }));
vi.mock('../../app-config', () => ({ useAppConfigStore: () => ({}) }));
vi.mock('@lyvely/legacy-interface', () => ({
  ProfileVisibilityLevel: {},
  UnauthorizedServiceException: class {},
  VisitorMode: {},
}));

const next = vi.fn();
beforeEach(() => next.mockClear());

it('redirects to the logout route while a logout is pending', async () => {
  await authGuard.call(undefined, { path: '/stream', meta: {} } as any, {} as any, next);
  expect(next).toHaveBeenCalledExactlyOnceWith(PATH_LOGOUT);
});

it('lets the logout route retry a pending logout', async () => {
  await authGuard.call(undefined, { path: PATH_LOGOUT, meta: { isPublic: true } } as any, {} as any, next);
  expect(next).toHaveBeenCalledExactlyOnceWith();
});

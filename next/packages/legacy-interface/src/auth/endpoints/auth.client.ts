import { once } from 'lodash-es';
import {
  IAuthClient,
  ILoadUserResponse,
  ILoginResponse,
  IRefreshTokenResponse,
} from './auth.endpoint';
import { FieldValidationException, UnauthorizedServiceException } from '../../exceptions';
import { v2 } from '../../bridge/v2.bridge';
import { toUserModel } from '../../bridge/v2.mappers';

/** Sessions are cookies in v2, so there are no tokens to refresh or expire on the client. */
const NO_EXPIRATION = Number.MAX_SAFE_INTEGER;

export class AuthClient implements IAuthClient {
  async login(credentials: { email: string; password: string }): Promise<ILoginResponse> {
    const user = await v2()
      .core.auth.login(credentials)
      .then(() => v2().core.account.get())
      .catch((error) => {
        // Input v2 rejects, e.g. a username instead of an email, can't belong to an account.
        throw error instanceof FieldValidationException
          ? new UnauthorizedServiceException()
          : error;
      });
    return { user: toUserModel(user), vid: user.id, token_expiration: NO_EXPIRATION };
  }

  async logout(_vid?: string) {
    await v2().core.auth.logout();
  }

  async loadUser(): Promise<ILoadUserResponse> {
    if (!(await v2().core.auth.me())) throw new UnauthorizedServiceException();
    return { user: toUserModel(await v2().core.account.get()), token_expiration: NO_EXPIRATION };
  }

  async refresh(_vid?: string): Promise<IRefreshTokenResponse> {
    return { token_expiration: NO_EXPIRATION } as IRefreshTokenResponse;
  }
}

export const useAuthClient = once(() => new AuthClient());

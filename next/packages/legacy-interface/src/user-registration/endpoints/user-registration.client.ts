import { IUserRegistrationClient } from './user-registration.endpoint';
import { once } from 'lodash-es';
import { OtpInfo, ResendOtp } from '../../otp';
import { VerifyEmailDto } from '../../user-account';
import { v2 } from '../../bridge/v2.bridge';
import { toUserModel } from '../../bridge/v2.mappers';

/** `register` returns `null` if the user was signed in right away, as no verification is required. */
export class UserRegistrationClient implements IUserRegistrationClient {
  async register(input: {
    email: string;
    password: string;
    displayName: string;
    inviteToken?: string;
    locale?: string;
    timezone?: string;
  }): Promise<OtpInfo> {
    const { otp } = await v2().core.auth.register(input);
    return (otp && new OtpInfo(otp)) as OtpInfo;
  }

  async verifyEmail({ emailOrUsername, otp }: VerifyEmailDto) {
    await v2().core.auth.verifyEmail({ email: emailOrUsername, code: otp });
    const user = await v2().core.account.get();
    return { user: toUserModel(user), vid: user.id, token_expiration: Number.MAX_SAFE_INTEGER };
  }

  async resendVerifyEmail({ emailOrUsername }: ResendOtp): Promise<OtpInfo> {
    return new OtpInfo(await v2().core.auth.resendVerification({ email: emailOrUsername }));
  }

  /** Taken emails are reported when registering. */
  async checkUserEmail(_model?: unknown): Promise<void> {}

  /** v2 has no usernames; the name is the display name. */
  async checkUsername(_model?: unknown): Promise<void> {}
}

export const useUserRegistrationClient = once(() => new UserRegistrationClient());

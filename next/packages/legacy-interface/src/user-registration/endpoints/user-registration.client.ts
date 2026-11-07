import { IUserRegistrationClient } from './user-registration.endpoint';
import { UserRegistration } from '../models';
import { once } from 'lodash-es';
import { OtpInfo, ResendOtp } from '../../otp';
import { VerifyEmailDto } from '../../user-account';
import { FieldValidationException } from '../../exceptions';
import { notPorted, v2 } from '../../bridge/v2.bridge';

/**
 * v2 has no email verification yet: `register` creates the user and signs them in, and returns `null` instead of
 * the one-time password info v1 needed for the verification step.
 */
export class UserRegistrationClient implements IUserRegistrationClient {
  async register(model: UserRegistration): Promise<OtpInfo> {
    await v2()
      .core.auth.register({ email: model.email, password: model.password, displayName: model.username })
      .catch((error) => {
        if (!(error instanceof FieldValidationException)) throw error;
        // The form has no `displayName` field; v1's username is v2's display name.
        const fields = error
          .getFields()
          .map((field) => (field.property === 'displayName' ? { ...field, property: 'username' } : field));
        throw new FieldValidationException(fields);
      });
    return null as unknown as OtpInfo;
  }

  async verifyEmail(_verifyEmail: VerifyEmailDto) {
    return notPorted('Email verification');
  }

  async resendVerifyEmail(_dto: ResendOtp): Promise<OtpInfo> {
    return notPorted('Email verification');
  }

  /** Taken emails are reported when registering. */
  async checkUserEmail(_model?: unknown): Promise<void> {}

  /** v2 has no usernames; the name is the display name. */
  async checkUsername(_model?: unknown): Promise<void> {}
}

export const useUserRegistrationClient = once(() => new UserRegistrationClient());

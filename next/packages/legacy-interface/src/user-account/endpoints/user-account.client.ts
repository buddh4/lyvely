import { SetLanguageDto, SetTimezoneDto, CalendarPreferences } from '../../common';
import { AddEmailDto, VerifyEmailDto } from '../dtos';
import { OtpInfo, ResendOtp } from '../../otp';
import { IUserAccountClient } from './user-account.endpoint';
import { once } from 'lodash-es';
import { userAccountRepository } from './user-account.repository';
import { unwrapAndTransformResponse, unwrapResponse } from '../../endpoints';
import { SettingsUpdateResponse } from '../../settings';
import { AvatarModel } from '../../avatars';
import { v2 } from '../../bridge/v2.bridge';

export class UserAccountClient implements IUserAccountClient {
  async addEmail(dto: AddEmailDto) {
    return unwrapAndTransformResponse(userAccountRepository.addEmail(dto), OtpInfo);
  }

  async verifyEmail(dto: VerifyEmailDto) {
    return unwrapResponse(userAccountRepository.verifyEmail(dto));
  }

  async resendOtp(dto: ResendOtp) {
    return unwrapAndTransformResponse(userAccountRepository.resendOtp(dto), OtpInfo);
  }

  async updateAvatar(formData: FormData) {
    return new AvatarModel(
      await v2().core.account.setAvatar({ file: formData.get('file') as File })
    );
  }

  async setLanguage({ locale }: SetLanguageDto): Promise<void> {
    await v2().core.account.update({ locale });
  }

  async setTimezone({ timezone }: SetTimezoneDto): Promise<void> {
    await v2().core.account.update({ timezone });
  }

  async setCalendarPreferences({
    weekStart,
    yearStart,
  }: CalendarPreferences): Promise<SettingsUpdateResponse> {
    const { settings } = await v2().core.account.update({ calendar: { weekStart, yearStart } });
    return new SettingsUpdateResponse({ settings });
  }
}

export const useUserAccountClient = once(() => new UserAccountClient());

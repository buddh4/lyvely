import { ICaptchaService } from './captcha.endpoint';
import { CaptchaChallenge } from '../models';
import { once } from 'lodash-es';
import captchaRepository from './captcha.repository';
import {
  IProfileApiRequestOptions,
  unwrapAndTransformResponse,
  unwrapResponse,
} from '../../endpoints';

export class CaptchaClient implements ICaptchaService {
  async challenge(options?: IProfileApiRequestOptions) {
    return unwrapAndTransformResponse(captchaRepository.createChallenge(options), CaptchaChallenge);
  }

  async refresh(identity: string, options?: IProfileApiRequestOptions) {
    return unwrapResponse(captchaRepository.refresh(identity, options));
  }
}

export const useCaptchaClient = once(() => new CaptchaClient());

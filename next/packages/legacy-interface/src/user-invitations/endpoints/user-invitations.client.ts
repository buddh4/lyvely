import { IUserInvitationsClient } from './user-invitations.endpoint';
import { InvitationRequest, MailInvitationInfo, UserInvitationInfo } from '../models';
import { once } from 'lodash-es';
import { v2 } from '../../bridge/v2.bridge';

type V2InvitationInfo = Awaited<
  ReturnType<ReturnType<typeof v2>['core']['invitations']['byToken']>
>;

function toHost({ inviter }: V2InvitationInfo) {
  return { hostId: inviter.id, hostGuid: inviter.id, hostName: inviter.displayName };
}

export class UserInvitationsClient implements IUserInvitationsClient {
  async sendInvitations({ invites, pid }: InvitationRequest): Promise<void> {
    await v2().core.invitations.send({ wid: pid, emails: invites.map(({ email }) => email) });
  }

  async getMailInvitationInfo(token: string): Promise<MailInvitationInfo> {
    const info = await v2().core.invitations.byToken({ token });
    return new MailInvitationInfo({
      ...toHost(info),
      email: info.email,
      pid: info.wid ?? undefined,
      profileName: info.workspaceName ?? undefined,
      profileGuid: info.wid ?? undefined,
      isVerifiedMail: info.hasAccount,
    });
  }

  async getUserInvitationInfo(pid: string): Promise<UserInvitationInfo> {
    const info = await v2().core.invitations.mine({ wid: pid });
    return new UserInvitationInfo({
      ...toHost(info),
      pid,
      profileName: info.workspaceName ?? '',
      profileGuid: pid,
    });
  }

  async accept(pid: string): Promise<void> {
    await v2().core.invitations.accept({ wid: pid });
  }

  /** v2 has no declining; an invitation that isn't accepted expires. */
  async decline(_pid: string): Promise<void> {}
}

export const useUserInvitationsClient = once(() => new UserInvitationsClient());

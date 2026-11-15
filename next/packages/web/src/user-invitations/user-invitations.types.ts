import type { LyvelyClient } from '@lyvely/core/client';

/** An invitation as the invited user sees it, see `invitations.byToken`. */
export type InvitationInfo = Awaited<ReturnType<LyvelyClient['core']['invitations']['byToken']>>;

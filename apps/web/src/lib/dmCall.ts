import { DM_CALL_CHANNEL_PREFIX, type DmCallPeer, type FriendUser } from '@kzzt/shared';

/** Private call in progress in THIS window (ringing, then answered). */
export interface DmCallState {
  callId: string;
  /** Virtual channel of the voice engine ("call:<id>") */
  channelId: string;
  peer: DmCallPeer;
  video: boolean;
  direction: 'outgoing' | 'incoming';
  status: 'ringing' | 'active';
}

/** True for a private call's virtual channel (not a server voice channel). */
export function isDmCallChannel(channelId: string | null | undefined): boolean {
  return !!channelId && channelId.startsWith(DM_CALL_CHANNEL_PREFIX);
}

/** Contact to open in private messages for a call partner. */
export function peerAsFriend(peer: DmCallPeer): FriendUser {
  return {
    id: peer.id,
    username: peer.username,
    discriminator: peer.discriminator,
    avatarUrl: peer.avatarUrl,
    status: 'ONLINE',
  };
}

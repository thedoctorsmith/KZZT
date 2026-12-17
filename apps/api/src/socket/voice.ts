import { randomUUID } from 'crypto';
import type {
  DirectMessage,
  DmCallEndReason,
  DmCallEvent,
  DmCallPeer,
  VoiceParticipant,
} from '@kzzt/shared';
import { DM_CALL_CHANNEL_PREFIX, callEventText } from '@kzzt/shared';
import { AuthService } from '../services/auth.service.js';
import { FriendService } from '../services/friend.service.js';
import { getChannelServerIdIfMember, isServerMember, resolveUser } from './context.js';

import type { AppServer, AppSocket } from './context.js';

/** Voice channels and private calls: in-memory state, events and WebRTC signaling relay. */
export function setupVoice(io: AppServer, deps: { isOnline: (userId: string) => boolean }) {
  // In-memory tracking of voice channel participants
  const voiceParticipants = new Map<string, VoiceParticipant>(); // userId -> VoiceParticipant
  const socketToVoiceUser = new Map<string, string>(); // socketId -> userId

  // Voice announcements (who joins, leaves, mutes…) only concern the server members
  // (room server:…, joined after a membership check) and the channel participants (room voice:…,
  // whether or not they are looking at that server). Never everyone.
  const voiceAudience = (serverId: string, channelId: string, ...extraRooms: string[]) =>
    io.to([...(serverId ? [`server:${serverId}`] : []), `voice:${channelId}`, ...extraRooms]);

  // ----------------------------------------------------------------------------------------------
  // PRIVATE CALLS (two people). The server is the referee: one call per person, 30 s of
  // ringing, ends for both as soon as one hangs up, 30 s to come back after a network drop.
  // Once answered, the call goes through the voice engine with the virtual channel "call:<id>".
  // ----------------------------------------------------------------------------------------------
  interface DmCall {
    id: string;
    channelId: string;
    callerId: string;
    calleeId: string;
    video: boolean;
    state: 'ringing' | 'active';
    /** When the call was answered (ms), for the duration shown in the conversation */
    acceptedAt: number | null;
    callerSocketId: string;
    ringTimer: ReturnType<typeof setTimeout> | null;
    graceTimers: Map<string, ReturnType<typeof setTimeout>>;
  }
  const RING_TIMEOUT_MS = 30_000;
  const RECONNECT_GRACE_MS = 30_000;
  const dmCalls = new Map<string, DmCall>(); // callId -> appel
  const userDmCall = new Map<string, string>(); // userId -> callId

  const callIdFromChannel = (channelId: string) =>
    channelId.startsWith(DM_CALL_CHANNEL_PREFIX)
      ? channelId.slice(DM_CALL_CHANNEL_PREFIX.length)
      : null;

  const callPeerProfile = async (userId: string): Promise<DmCallPeer> => {
    const u = await AuthService.getUserById(userId);
    return {
      id: userId,
      username: u?.username || 'Utilisateur',
      discriminator: u?.discriminator || '0001',
      avatarUrl: u?.avatarUrl || null,
    };
  };

  /** Removes a participant from voice (no announcement: the call ends for both). */
  const dropVoiceParticipant = (userId: string, channelId: string) => {
    const participant = voiceParticipants.get(userId);
    if (participant?.channelId !== channelId) return;
    voiceParticipants.delete(userId);
    for (const [socketId, voiceUserId] of socketToVoiceUser) {
      if (voiceUserId === userId) socketToVoiceUser.delete(socketId);
    }
    io.in(`user:${userId}`).socketsLeave(`voice:${channelId}`);
  };

  const endDmCall = (call: DmCall, reason: DmCallEndReason, byUserId?: string) => {
    if (!dmCalls.has(call.id)) return;
    dmCalls.delete(call.id);
    if (call.ringTimer) clearTimeout(call.ringTimer);
    call.graceTimers.forEach((t) => clearTimeout(t));
    for (const uid of [call.callerId, call.calleeId]) {
      if (userDmCall.get(uid) === call.id) userDmCall.delete(uid);
      dropVoiceParticipant(uid, call.channelId);
    }
    io.to([`user:${call.callerId}`, `user:${call.calleeId}`]).emit('call:ended', {
      callId: call.id,
      reason,
      byUserId,
    });
    console.log(`📞 Appel privé ${call.id} terminé (${reason})`);
    recordDmCallEvent(call, reason).catch((err) =>
      console.error('Erreur trace appel privé :', err),
    );
  };

  /** Call row in the private conversation (sender: the caller). Only a missed call counts as unread. */
  const recordDmCallEvent = async (call: DmCall, reason: DmCallEndReason) => {
    const event: DmCallEvent =
      call.acceptedAt !== null
        ? {
            outcome: 'ended',
            video: call.video,
            durationSec: Math.round((Date.now() - call.acceptedAt) / 1000),
          }
        : { outcome: reason === 'declined' ? 'declined' : 'missed', video: call.video };
    const caller = await AuthService.getUserById(call.callerId);
    if (!caller) return;
    const dmMessage: DirectMessage = {
      id: randomUUID(),
      senderId: call.callerId,
      recipientId: call.calleeId,
      content: callEventText(event),
      attachments: [],
      replyTo: null,
      reactions: [],
      callEvent: event,
      sender: {
        id: caller.id,
        username: caller.username,
        discriminator: caller.discriminator || '0001',
        avatarUrl: caller.avatarUrl || null,
        createdAt: caller.createdAt,
      },
      createdAt: new Date().toISOString(),
    };
    await FriendService.saveDirectMessage(dmMessage, event.outcome !== 'missed');
    io.to([`user:${call.callerId}`, `user:${call.calleeId}`]).emit('dm:new', dmMessage);
  };

  const acceptDmCall = (call: DmCall, acceptedBySocketId: string) => {
    if (call.state !== 'ringing') return;
    call.state = 'active';
    call.acceptedAt = Date.now();
    if (call.ringTimer) clearTimeout(call.ringTimer);
    call.ringTimer = null;
    io.to([`user:${call.callerId}`, `user:${call.calleeId}`]).emit('call:accepted', {
      callId: call.id,
      acceptedBySocketId,
      callerSocketId: call.callerSocketId,
    });
  };

  /** Name and avatar of a voice participant after a profile change. */
  const updateProfile = (userId: string, username: string, avatarUrl: string | null) => {
    const participant = voiceParticipants.get(userId);
    if (participant) voiceParticipants.set(userId, { ...participant, username, avatarUrl });
  };

  /** User kicked from a server: removed from its voice channel. */
  const evictFromServer = (userId: string, serverId: string) => {
    const participant = voiceParticipants.get(userId);
    if (participant && participant.serverId === serverId) {
      voiceParticipants.delete(userId);
      for (const [socketId, voiceUserId] of socketToVoiceUser) {
        if (voiceUserId === userId) socketToVoiceUser.delete(socketId);
      }
      voiceAudience(participant.serverId, participant.channelId, `user:${userId}`).emit(
        'voice:user_left',
        {
          channelId: participant.channelId,
          userId,
        },
      );
    }
  };

  /** The user has no window left: a ringing call stops; an answered call leaves 30 s to come back. */
  const onUserOffline = (userId: string) => {
    const pendingCallId = userDmCall.get(userId);
    const pendingCall = pendingCallId ? dmCalls.get(pendingCallId) : undefined;
    if (pendingCall?.state === 'ringing') {
      endDmCall(pendingCall, pendingCall.callerId === userId ? 'cancelled' : 'missed', userId);
    } else if (pendingCall && !pendingCall.graceTimers.has(userId)) {
      pendingCall.graceTimers.set(
        userId,
        setTimeout(() => endDmCall(pendingCall, 'connection_lost', userId), RECONNECT_GRACE_MS),
      );
    }
  };

  /** Socket gone (disconnect or account switch): cleans up its voice state. */
  const release = (socket: AppSocket) => {
    const voiceUserId = socketToVoiceUser.get(socket.id);
    if (voiceUserId) {
      const participant = voiceParticipants.get(voiceUserId);
      const droppedCallId = participant ? callIdFromChannel(participant.channelId) : null;
      const droppedCall = droppedCallId ? dmCalls.get(droppedCallId) : undefined;
      if (participant && droppedCall) {
        // Private call: 30 s to come back (automatic app reconnection), otherwise the call ends
        voiceParticipants.delete(voiceUserId);
        voiceAudience('', participant.channelId).emit('voice:user_left', {
          channelId: participant.channelId,
          userId: voiceUserId,
        });
        if (!droppedCall.graceTimers.has(voiceUserId)) {
          droppedCall.graceTimers.set(
            voiceUserId,
            setTimeout(
              () => endDmCall(droppedCall, 'connection_lost', voiceUserId),
              RECONNECT_GRACE_MS,
            ),
          );
        }
      } else if (participant) {
        voiceParticipants.delete(voiceUserId);
        console.log(`🔇 [${participant.username}] déconnecté du vocal ${participant.channelId}`);
        voiceAudience(participant.serverId, participant.channelId).emit('voice:user_left', {
          channelId: participant.channelId,
          userId: voiceUserId,
        });
      }
      socketToVoiceUser.delete(socket.id);
    }
  };

  const register = (socket: AppSocket) => {
    socket.on(
      'voice:join',
      async ({ serverId, channelId, isMuted, isDeafened, isVideoEnabled, isScreenSharing }) => {
        const user = resolveUser(socket);
        if (!user) {
          socket.emit('error', {
            code: 'UNAUTHORIZED',
            message: 'Authentification requise pour rejoindre le vocal',
          });
          return;
        }

        const callId = callIdFromChannel(String(channelId ?? ''));
        if (callId) {
          // Private call: only its two participants, once answered
          const call = dmCalls.get(callId);
          if (
            !call ||
            call.state !== 'active' ||
            (call.callerId !== user.sub && call.calleeId !== user.sub) ||
            serverId !== ''
          ) {
            socket.emit('error', { code: 'FORBIDDEN', message: 'Appel terminé ou inaccessible' });
            return;
          }
          // Back after a disconnection: the call goes on
          const grace = call.graceTimers.get(user.sub);
          if (grace) {
            clearTimeout(grace);
            call.graceTimers.delete(user.sub);
          }
        } else {
          // The channel must belong to the announced server and the user must be a member
          const channelServerId = await getChannelServerIdIfMember(user.sub, channelId);
          if (!channelServerId || channelServerId !== serverId) {
            socket.emit('error', { code: 'FORBIDDEN', message: 'Accès refusé à ce canal vocal' });
            return;
          }
          // Joining a channel ends an ongoing private call (only one voice conversation at a time)
          const ongoing = userDmCall.get(user.sub);
          const ongoingCall = ongoing ? dmCalls.get(ongoing) : undefined;
          // (an incoming call that is still ringing is not affected: it can be answered later)
          if (
            ongoingCall &&
            (ongoingCall.state === 'active' || ongoingCall.callerId === user.sub)
          ) {
            endDmCall(
              ongoingCall,
              ongoingCall.state === 'ringing' ? 'cancelled' : 'hangup',
              user.sub,
            );
          }
        }

        // If the user was already in another voice channel, remove them from it first
        const existing = voiceParticipants.get(user.sub);
        if (existing) {
          voiceParticipants.delete(user.sub);
          socket.leave(`voice:${existing.channelId}`);
          voiceAudience(existing.serverId, existing.channelId).emit('voice:user_left', {
            channelId: existing.channelId,
            userId: user.sub,
          });
        }

        // Fetch fresh profile info (avatar, discriminator)
        const fullUser = await AuthService.getUserById(user.sub);

        const participant: VoiceParticipant = {
          userId: user.sub,
          username: fullUser?.username || user.username,
          discriminator: fullUser?.discriminator || '0001',
          avatarUrl: fullUser?.avatarUrl || null,
          channelId,
          serverId,
          isMuted: !!isMuted,
          isDeafened: !!isDeafened,
          isVideoEnabled: !!isVideoEnabled,
          isScreenSharing: !!isScreenSharing,
          joinedAt: new Date().toISOString(),
        };

        voiceParticipants.set(user.sub, participant);
        // One voice connection per person: the most recent one. An old connection not yet
        // detected as dead (page reloaded, quick reconnection) would otherwise receive the
        // signaling messages instead, and the link would never be established.
        for (const [otherSocketId, voiceUserId] of socketToVoiceUser) {
          if (voiceUserId === user.sub && otherSocketId !== socket.id) {
            socketToVoiceUser.delete(otherSocketId);
            io.in(otherSocketId).socketsLeave(`voice:${channelId}`);
          }
        }
        socketToVoiceUser.set(socket.id, user.sub);
        socket.join(`voice:${channelId}`);

        console.log(
          `🎙️ [${participant.username}] est entré dans le canal vocal ${channelId} (serveur ${serverId}, vidéo: ${!!isVideoEnabled}, écran: ${!!isScreenSharing})`,
        );

        // Notify the server members and the channel participants
        voiceAudience(serverId, channelId).emit('voice:user_joined', { participant });

        // Send the new participant every voice member of the server (or of their private call)
        const serverParticipants = Array.from(voiceParticipants.values()).filter((p) =>
          callId ? p.channelId === channelId : p.serverId === serverId,
        );
        socket.emit('voice:server_state', { participants: serverParticipants });
      },
    );

    socket.on('voice:leave', () => {
      const user = resolveUser(socket);
      if (!user) return;

      const participant = voiceParticipants.get(user.sub);
      // Leaving a private call = hanging up (for both)
      const leftCallId = participant ? callIdFromChannel(participant.channelId) : null;
      const leftCall = leftCallId ? dmCalls.get(leftCallId) : undefined;
      if (leftCall) {
        endDmCall(leftCall, 'hangup', user.sub);
        return;
      }
      if (participant) {
        voiceParticipants.delete(user.sub);
        socketToVoiceUser.delete(socket.id);
        console.log(
          `🔇 [${participant.username}] a quitté le canal vocal ${participant.channelId}`,
        );
        voiceAudience(participant.serverId, participant.channelId).emit('voice:user_left', {
          channelId: participant.channelId,
          userId: user.sub,
        });
        socket.leave(`voice:${participant.channelId}`);
      }
    });

    socket.on(
      'voice:state_update',
      ({ channelId, isMuted, isDeafened, isVideoEnabled, isScreenSharing }) => {
        const user = resolveUser(socket);
        if (!user) return;

        const participant = voiceParticipants.get(user.sub);
        if (participant && participant.channelId === channelId) {
          participant.isMuted = isMuted;
          participant.isDeafened = isDeafened;
          if (isVideoEnabled !== undefined) participant.isVideoEnabled = isVideoEnabled;
          if (isScreenSharing !== undefined) participant.isScreenSharing = isScreenSharing;

          voiceAudience(participant.serverId, participant.channelId).emit('voice:state_changed', {
            channelId,
            userId: user.sub,
            isMuted,
            isDeafened,
            isVideoEnabled: participant.isVideoEnabled,
            isScreenSharing: participant.isScreenSharing,
          });
        }
      },
    );

    socket.on('voice:get_server_state', async ({ serverId }) => {
      const user = resolveUser(socket);
      if (!user || !(await isServerMember(user.sub, serverId))) return;
      if (!serverId) return;
      const serverParticipants = Array.from(voiceParticipants.values()).filter(
        (p) => p.serverId === serverId,
      );
      socket.emit('voice:server_state', { participants: serverParticipants });
    });

    // ----------------------------------------------------
    // PRIVATE CALLS
    // ----------------------------------------------------
    socket.on('call:invite', async ({ friendId, video }) => {
      const user = resolveUser(socket);
      if (!user || typeof friendId !== 'string' || friendId === user.sub) return;
      const unavailable = (reason: 'busy' | 'offline' | 'forbidden' | 'already_in_call') =>
        socket.emit('call:unavailable', { friendId, reason });

      if (!(await FriendService.canDirectMessage(user.sub, friendId)))
        return unavailable('forbidden');
      const [callerProfile, calleeProfile] = await Promise.all([
        callPeerProfile(user.sub),
        callPeerProfile(friendId),
      ]);

      // From here on, no more awaits: checks, creation and announcements in one go
      // (otherwise two simultaneous crossed calls could be "answered" before ringing)
      // Crossed calls: the friend is already calling me → answer their call
      const friendCallId = userDmCall.get(friendId);
      const friendCall = friendCallId ? dmCalls.get(friendCallId) : undefined;
      if (
        friendCall?.state === 'ringing' &&
        friendCall.callerId === friendId &&
        friendCall.calleeId === user.sub
      ) {
        return acceptDmCall(friendCall, socket.id);
      }

      const myCallId = userDmCall.get(user.sub);
      if (myCallId && dmCalls.has(myCallId)) return unavailable('already_in_call');
      if (friendCall) return unavailable('busy');
      if (!deps.isOnline(friendId)) return unavailable('offline');

      const call: DmCall = {
        id: randomUUID(),
        channelId: '',
        callerId: user.sub,
        calleeId: friendId,
        video: !!video,
        state: 'ringing',
        acceptedAt: null,
        callerSocketId: socket.id,
        ringTimer: null,
        graceTimers: new Map(),
      };
      call.channelId = `${DM_CALL_CHANNEL_PREFIX}${call.id}`;
      dmCalls.set(call.id, call);
      userDmCall.set(user.sub, call.id);
      userDmCall.set(friendId, call.id);
      call.ringTimer = setTimeout(() => endDmCall(call, 'missed'), RING_TIMEOUT_MS);

      io.to(`user:${user.sub}`).emit('call:ringing', {
        callId: call.id,
        channelId: call.channelId,
        peer: calleeProfile,
        video: call.video,
        ownerSocketId: socket.id,
      });
      io.to(`user:${friendId}`).emit('call:incoming', {
        callId: call.id,
        channelId: call.channelId,
        peer: callerProfile,
        video: call.video,
      });
      console.log(
        `📞 Appel privé ${call.id} : ${callerProfile.username} → ${calleeProfile.username}${call.video ? ' (vidéo)' : ''}`,
      );
    });

    socket.on('call:accept', ({ callId }) => {
      const user = resolveUser(socket);
      const call = typeof callId === 'string' ? dmCalls.get(callId) : undefined;
      if (!user || !call || call.calleeId !== user.sub || call.state !== 'ringing') return;
      acceptDmCall(call, socket.id);
    });

    socket.on('call:decline', ({ callId }) => {
      const user = resolveUser(socket);
      const call = typeof callId === 'string' ? dmCalls.get(callId) : undefined;
      if (!user || !call || call.calleeId !== user.sub || call.state !== 'ringing') return;
      endDmCall(call, 'declined', user.sub);
    });

    socket.on('call:cancel', ({ callId }) => {
      const user = resolveUser(socket);
      const call = typeof callId === 'string' ? dmCalls.get(callId) : undefined;
      if (!user || !call || call.callerId !== user.sub || call.state !== 'ringing') return;
      endDmCall(call, 'cancelled', user.sub);
    });

    socket.on('call:hangup', ({ callId }) => {
      const user = resolveUser(socket);
      const call = typeof callId === 'string' ? dmCalls.get(callId) : undefined;
      if (!user || !call || (call.callerId !== user.sub && call.calleeId !== user.sub)) return;
      endDmCall(
        call,
        call.state === 'ringing'
          ? call.callerId === user.sub
            ? 'cancelled'
            : 'declined'
          : 'hangup',
        user.sub,
      );
    });

    // Peer-to-peer WebRTC signaling relay (offers, answers, ICE candidates)
    socket.on('voice:signal', ({ targetUserId, signal, type, streams }) => {
      const user = resolveUser(socket);
      if (!user) return;

      // Relayed only between participants in the same voice channel
      const sender = voiceParticipants.get(user.sub);
      const target = voiceParticipants.get(targetUserId);
      if (!sender || !target || sender.channelId !== target.channelId) return;

      // Find the recipient's socket
      for (const [sId, uId] of socketToVoiceUser.entries()) {
        if (uId === targetUserId) {
          io.to(sId).emit('voice:signal', {
            channelId: sender.channelId,
            senderUserId: user.sub,
            signal,
            type,
            // Id of the screen-share stream (so it is not mistaken for the camera)
            ...(typeof streams?.screen === 'string' && streams.screen.length <= 100
              ? { streams: { screen: streams.screen } }
              : {}),
          });
          break;
        }
      }
    });
  };

  return { register, release, onUserOffline, updateProfile, evictFromServer };
}

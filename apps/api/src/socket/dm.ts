import { publicMessage } from '../config/publicError.js';
import { AuthService } from '../services/auth.service.js';
import { FriendService } from '../services/friend.service.js';
import {
  parseMessageExtras,
  resolveDmReply,
  viewSelfDestruct,
} from '../services/message-payload.js';
import { messageTextOrFallback } from '../services/message.service.js';
import {
  MESSAGE_BURST,
  MESSAGE_WINDOW_MS,
  UUID_REGEX,
  checkSocketRateLimit,
  getDmParticipants,
  resolveUser,
} from './context.js';
import type { DirectMessage } from '@kzzt/shared';

import type { AppServer, AppSocket } from './context.js';

/** Private messages (send, reveal, reaction, delete, edit, typing). */
export function registerDmHandlers(
  io: AppServer,
  socket: AppSocket,
  deps: { shouldRelayTyping: (key: string, isTyping: boolean) => boolean },
) {
  const { shouldRelayTyping } = deps;

  // ----------------------------------------------------
  // REALTIME PRIVATE MESSAGES (DMs)
  // ----------------------------------------------------
  socket.on(
    'dm:send',
    async ({ recipientId, content, attachments, replyTo, poll, selfDestruct }) => {
      const user = resolveUser(socket);
      if (!user) {
        socket.emit('error', {
          code: 'UNAUTHORIZED',
          message: 'Authentification requise pour envoyer un message privé',
        });
        return;
      }

      if ((!content || !content.trim()) && (!attachments || attachments.length === 0) && !poll)
        return;

      // Maximum length check (3,000 characters)
      if (content && content.length > 3000) {
        socket.emit('error', {
          code: 'MESSAGE_TOO_LONG',
          message: 'La transmission dépasse la limite maximale de 3000 caractères.',
        });
        return;
      }

      // Same anti-flood limit as channel messages
      if (!checkSocketRateLimit(user.sub, MESSAGE_BURST, MESSAGE_WINDOW_MS)) {
        socket.emit('error', {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Ralentissez la cadence ! Vous envoyez des transmissions trop rapidement.',
        });
        return;
      }

      if (!(await FriendService.canDirectMessage(user.sub, recipientId))) {
        socket.emit('error', {
          code: 'DM_FORBIDDEN',
          message: 'Impossible d’envoyer un message privé à cet utilisateur.',
        });
        return;
      }

      try {
        const fullUser = await AuthService.getUserById(user.sub);
        if (!fullUser) return;

        // Attached data validated again; quoted message re-read within this conversation
        const extras = parseMessageExtras({ attachments, replyTo, poll, selfDestruct });

        const dmMessage: DirectMessage = {
          id: crypto.randomUUID(),
          senderId: user.sub,
          recipientId,
          content: messageTextOrFallback(content, extras.poll),
          attachments: extras.attachments as any,
          replyTo: await resolveDmReply(extras.replyToId, user.sub, recipientId),
          reactions: [],
          poll: extras.poll,
          selfDestruct: extras.selfDestruct,
          sender: {
            id: fullUser.id,
            username: fullUser.username,
            discriminator: fullUser.discriminator || '0001',
            avatarUrl: fullUser.avatarUrl || null,
            createdAt: fullUser.createdAt,
          },
          createdAt: new Date().toISOString(),
        };

        // Save to the database (a message that was not saved is never broadcast)
        await FriendService.saveDirectMessage(dmMessage);

        console.log(`✉️ Message privé de [${fullUser.username}] à [${recipientId}]`);

        // Broadcast right away to the recipient and the sender (self-destructing: content hidden from the recipient)
        io.to(`user:${recipientId}`).emit(
          'dm:new',
          viewSelfDestruct(dmMessage, user.sub, recipientId)!,
        );
        io.to(`user:${user.sub}`).emit('dm:new', viewSelfDestruct(dmMessage, user.sub, user.sub)!);
      } catch (err) {
        console.error('Erreur envoi message privé :', err);
        socket.emit('error', {
          code: 'DM_SEND_ERROR',
          message: publicMessage(err, 'Impossible d’envoyer le message privé'),
        });
      }
    },
  );

  // Decrypting a self-destructing private message by its recipient: the content only goes to them;
  // when their read ends, the message is deleted for both (safety net: hourly purge and re-read).
  socket.on('dm:reveal', async ({ messageId }) => {
    const user = resolveUser(socket);
    if (!user) return;

    try {
      const dm = await FriendService.revealDirectMessage(messageId, user.sub);
      const view = dm && viewSelfDestruct(dm, dm.senderId, user.sub);
      if (!dm || !view?.selfDestruct?.expiresAt) return;

      io.to(`user:${user.sub}`).emit('dm:revealed', {
        messageId,
        selfDestruct: view.selfDestruct,
        content: view.content,
        attachments: view.attachments,
      });
      io.to(`user:${dm.senderId}`).emit('dm:revealed', {
        messageId,
        selfDestruct: viewSelfDestruct(dm, dm.senderId, dm.senderId)!.selfDestruct!,
      });

      const remainingMs = Math.max(0, Date.parse(view.selfDestruct.expiresAt) - Date.now());
      setTimeout(async () => {
        try {
          const destroyed = await FriendService.destroyDirectMessage(messageId);
          if (destroyed) {
            io.to(`user:${destroyed.senderId}`)
              .to(`user:${destroyed.recipientId}`)
              .emit('dm:deleted', { messageId });
          }
        } catch (e) {
          console.warn('Erreur auto-destruction message direct:', e);
        }
      }, remainingMs);
    } catch (err) {
      console.warn('Erreur dm:reveal:', err);
    }
  });

  // Realtime reaction on a private message
  socket.on('dm:reaction', async ({ messageId, emoji }) => {
    const user = resolveUser(socket);
    if (!user || typeof emoji !== 'string' || !emoji || emoji.length > 32) return;

    try {
      const reactions = await FriendService.toggleReaction(messageId, user.sub, emoji);
      const dm = await getDmParticipants(messageId);
      if (dm) {
        io.to(`user:${dm.senderId}`).emit('dm:reaction', { messageId, reactions });
        io.to(`user:${dm.recipientId}`).emit('dm:reaction', { messageId, reactions });
      }
    } catch (err) {
      console.warn('Erreur réaction DM:', err);
    }
  });

  // Realtime private message deletion
  socket.on('dm:delete', async ({ messageId }) => {
    const user = resolveUser(socket);
    if (!user) return;

    try {
      const dm = await getDmParticipants(messageId);
      // A call row can be deleted by either participant
      const canDelete =
        dm && (dm.senderId === user.sub || (dm.callEvent && dm.recipientId === user.sub));
      if (!dm || !canDelete) return;
      await FriendService.deleteDirectMessage(messageId, user.sub);
      io.to(`user:${dm.senderId}`).to(`user:${dm.recipientId}`).emit('dm:deleted', { messageId });
    } catch (err) {
      console.warn('Erreur suppression DM:', err);
    }
  });

  socket.on('dm:edit', async ({ messageId, content }) => {
    const user = resolveUser(socket);
    if (
      !user ||
      typeof messageId !== 'string' ||
      !UUID_REGEX.test(messageId) ||
      typeof content !== 'string'
    )
      return;
    if (!checkSocketRateLimit(user.sub, MESSAGE_BURST, MESSAGE_WINDOW_MS)) return;
    try {
      const edited = await FriendService.editDirectMessage(messageId, user.sub, content);
      if (!edited) return;
      io.to(`user:${edited.senderId}`).to(`user:${edited.recipientId}`).emit('dm:edited', {
        messageId,
        content: edited.content,
        updatedAt: edited.updatedAt,
      });
    } catch (err) {
      socket.emit('error', {
        code: 'MESSAGE_EDIT_ERROR',
        message: publicMessage(err, 'Impossible de modifier le message'),
      });
    }
  });

  // Permission to write to each recipient, cached for 30 s: the indicator is sent every few seconds
  const dmTypingAllowed = new Map<string, { ok: boolean; until: number }>();
  socket.on('dm:typing', async ({ recipientId, isTyping }) => {
    const user = resolveUser(socket);
    if (!user || typeof recipientId !== 'string') return;
    let cached = dmTypingAllowed.get(recipientId);
    if (!cached || cached.until < Date.now()) {
      cached = {
        ok: await FriendService.canDirectMessage(user.sub, recipientId),
        until: Date.now() + 30_000,
      };
      if (dmTypingAllowed.size > 200) dmTypingAllowed.clear();
      dmTypingAllowed.set(recipientId, cached);
    }
    if (!cached.ok || !shouldRelayTyping(`d:${recipientId}`, !!isTyping)) return;
    socket.to(`user:${recipientId}`).emit('dm:typing', {
      senderId: user.sub,
      isTyping: !!isTyping,
    });
  });
}

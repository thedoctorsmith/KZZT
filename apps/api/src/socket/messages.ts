import { publicMessage } from '../config/publicError.js';
import { FriendService } from '../services/friend.service.js';
import { parseMessageExtras, viewSelfDestruct } from '../services/message-payload.js';
import { MessageService, SlowmodeError } from '../services/message.service.js';
import {
  MESSAGE_BURST,
  MESSAGE_WINDOW_MS,
  UUID_REGEX,
  checkSocketRateLimit,
  getDmParticipants,
  getMessageChannelId,
  resolveUser,
} from './context.js';
import type { ChatMessage } from '@kzzt/shared';

import type { AppServer, AppSocket } from './context.js';

/** Channel messages (send, reveal, poll vote, reaction, delete, edit, pin) and the typing indicator. */
export function registerChannelMessageHandlers(
  io: AppServer,
  socket: AppSocket,
  deps: {
    shouldRelayTyping: (key: string, isTyping: boolean) => boolean;
    notifyChannelActivity: (message: ChatMessage) => Promise<void>;
  },
) {
  const { shouldRelayTyping, notifyChannelActivity } = deps;

  // Sending a message, persisted in PostgreSQL
  socket.on(
    'message:send',
    async ({ channelId, content, attachments, replyTo, poll, selfDestruct, token }) => {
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

      try {
        const authorUser = resolveUser(socket, token);

        if (!authorUser) {
          console.warn(
            `⛔ Tentative d'envoi de message refusée (non-authentifié) sur le socket ${socket.id}`,
          );
          socket.emit('error', {
            code: 'UNAUTHORIZED',
            message: 'Vous devez être authentifié pour envoyer un message.',
          });
          return;
        }

        // Anti-flood rate limit check
        if (!checkSocketRateLimit(authorUser.sub, MESSAGE_BURST, MESSAGE_WINDOW_MS)) {
          socket.emit('error', {
            code: 'RATE_LIMIT_EXCEEDED',
            message: 'Ralentissez la cadence ! Vous envoyez des transmissions trop rapidement.',
          });
          return;
        }

        // Attached data validated again (a modified client can send anything)
        const extras = parseMessageExtras({ attachments, replyTo, poll, selfDestruct });

        // Persisted in PostgreSQL with attachments and verified author
        const savedMessage: ChatMessage = await MessageService.createMessage(
          authorUser.sub,
          channelId,
          content || '',
          extras.attachments,
          extras.replyToId ? { id: extras.replyToId, authorName: '', content: '' } : null,
          extras.poll,
          extras.selfDestruct,
        );

        console.log(
          `💬 Message créé par [${authorUser.username}] (${authorUser.sub}) dans salon ${channelId}`,
        );

        // Broadcast right away to every client in the channel (self-destructing: content hidden from all but the author)
        if (savedMessage.selfDestruct) {
          io.to(`channel:${channelId}`)
            .except(`user:${authorUser.sub}`)
            .emit('message:new', viewSelfDestruct(savedMessage, authorUser.sub, '')!);
          io.to(`user:${authorUser.sub}`).emit(
            'message:new',
            viewSelfDestruct(savedMessage, authorUser.sub, authorUser.sub)!,
          );
        } else {
          io.to(`channel:${channelId}`).emit('message:new', savedMessage);
        }
        void notifyChannelActivity(savedMessage);
      } catch (err) {
        if (err instanceof SlowmodeError) {
          socket.emit('error', {
            code: 'SLOWMODE',
            message: err.message,
            retryAfter: err.retryAfter,
          });
          return;
        }
        console.error('Erreur lors de la persistance du message:', err);
        socket.emit('error', {
          code: 'MESSAGE_SEND_ERROR',
          message: publicMessage(err, 'Impossible d’envoyer le message'),
        });
      }
    },
  );

  // Decrypting a self-destructing channel message: the content only goes to whoever opens it, the author
  // gets their reader count. Each reader has their own countdown; the message disappears on their
  // side at the end (the app deletes it, the server stops sending it) and from the database 24 h after sending.
  socket.on('message:reveal', async ({ messageId }) => {
    const user = resolveUser(socket);
    if (!user) return;

    try {
      const msg = await MessageService.revealMessage(messageId, user.sub);
      const view = msg && viewSelfDestruct(msg, msg.authorId, user.sub);
      if (!msg || !view?.selfDestruct) return;

      io.to(`user:${user.sub}`).emit('message:revealed', {
        channelId: msg.channelId,
        messageId,
        selfDestruct: view.selfDestruct,
        content: view.content,
        attachments: view.attachments,
      });
      io.to(`user:${msg.authorId}`).emit('message:revealed', {
        channelId: msg.channelId,
        messageId,
        selfDestruct: viewSelfDestruct(msg, msg.authorId, msg.authorId)!.selfDestruct!,
      });
    } catch (err) {
      console.warn('Erreur message:reveal:', err);
    }
  });

  // Poll vote (channel or private message)
  socket.on(
    'message:poll_vote',
    async ({ messageId, channelId, recipientId, optionId, optionIds, clear }) => {
      const user = resolveUser(socket);
      if (!user) return;

      const ids = optionIds || (optionId ? [optionId] : []);

      try {
        if (channelId) {
          const poll = await MessageService.votePoll(messageId, user.sub, ids, clear);
          const realChannelId = await getMessageChannelId(messageId);
          if (realChannelId) {
            io.to(`channel:${realChannelId}`).emit('message:poll_update', {
              messageId,
              channelId: realChannelId,
              poll,
            });
          }
        } else if (recipientId) {
          const poll = await FriendService.voteDmPoll(messageId, user.sub, ids, clear);
          const dm = await getDmParticipants(messageId);
          if (dm) {
            const otherId = dm.senderId === user.sub ? dm.recipientId : dm.senderId;
            const payload = { messageId, recipientId: otherId, senderId: user.sub, poll };
            io.to(`user:${otherId}`).emit('message:poll_update', payload);
            io.to(`user:${user.sub}`).emit('message:poll_update', payload);
          }
        }
      } catch (err) {
        console.warn('Erreur vote sondage:', err);
        socket.emit('error', {
          code: 'POLL_VOTE_ERROR',
          message: publicMessage(err, 'Impossible d’enregistrer le vote'),
        });
      }
    },
  );

  // Realtime reaction on a channel message
  socket.on('message:reaction', async ({ messageId, emoji }) => {
    const user = resolveUser(socket);
    if (!user || typeof emoji !== 'string' || !emoji || emoji.length > 32) return;

    try {
      const reactions = await MessageService.toggleReaction(messageId, user.sub, emoji);
      const realChannelId = await getMessageChannelId(messageId);
      if (realChannelId) {
        io.to(`channel:${realChannelId}`).emit('message:reaction', {
          channelId: realChannelId,
          messageId,
          reactions,
        });
      }
    } catch (err) {
      console.warn('Erreur réaction message:', err);
    }
  });

  // Realtime message deletion
  socket.on('message:delete', async ({ messageId }) => {
    const user = resolveUser(socket);
    if (!user) {
      socket.emit('error', {
        code: 'UNAUTHORIZED',
        message: 'Action non autorisée',
      });
      return;
    }

    try {
      const deleted = await MessageService.deleteMessage(messageId, user.sub);
      io.to(`channel:${deleted.channelId}`).emit('message:deleted', {
        channelId: deleted.channelId,
        messageId,
      });
    } catch (err) {
      console.error('Erreur suppression message:', err);
      socket.emit('error', {
        code: 'MESSAGE_DELETE_ERROR',
        message: publicMessage(err, 'Impossible de supprimer le message'),
      });
    }
  });

  // Message edit by its author
  socket.on('message:edit', async ({ messageId, content }) => {
    const user = resolveUser(socket);
    if (!user || typeof messageId !== 'string' || typeof content !== 'string') return;
    if (!checkSocketRateLimit(user.sub, MESSAGE_BURST, MESSAGE_WINDOW_MS)) return;
    try {
      const edited = await MessageService.editMessage(messageId, user.sub, content);
      if (!edited) return;
      io.to(`channel:${edited.channelId}`).emit('message:edited', {
        channelId: edited.channelId,
        messageId,
        content: edited.content,
        mentions: edited.mentions,
        updatedAt: edited.updatedAt,
      });
      // Only people added by the edit are notified
      if (edited.newMentions.length) {
        io.to(edited.newMentions.map((id) => `user:${id}`)).emit('channel:activity', {
          serverId: edited.serverId,
          channelId: edited.channelId,
          authorId: user.sub,
          mentions: edited.newMentions,
        });
      }
    } catch (err) {
      socket.emit('error', {
        code: 'MESSAGE_EDIT_ERROR',
        message: publicMessage(err, 'Impossible de modifier le message'),
      });
    }
  });

  // Pin / unpin (any server member)
  socket.on('message:pin', async ({ messageId, pinned }) => {
    const user = resolveUser(socket);
    if (!user || typeof messageId !== 'string' || !UUID_REGEX.test(messageId)) return;
    try {
      const result = await MessageService.setPinned(messageId, user.sub, !!pinned);
      io.to(`channel:${result.channelId}`).emit('message:pinned', {
        channelId: result.channelId,
        messageId,
        pinnedAt: result.pinnedAt,
        pinnedByName: result.pinnedByName,
      });
    } catch (err) {
      socket.emit('error', {
        code: 'MESSAGE_PIN_ERROR',
        message: publicMessage(err, 'Impossible d’épingler le message'),
      });
    }
  });

  socket.on('typing:start', ({ channelId }) => {
    const user = resolveUser(socket);
    // Only in a joined channel (so one we are a member of)
    if (!user || !socket.rooms.has(`channel:${channelId}`)) return;
    if (!shouldRelayTyping(`c:${channelId}`, true)) return;

    socket.to(`channel:${channelId}`).emit('typing:update', {
      channelId,
      userId: user.sub,
      username: user.username,
      isTyping: true,
    });
  });

  socket.on('typing:stop', ({ channelId }) => {
    const user = resolveUser(socket);
    if (!user || !socket.rooms.has(`channel:${channelId}`)) return;
    if (!shouldRelayTyping(`c:${channelId}`, false)) return;

    socket.to(`channel:${channelId}`).emit('typing:update', {
      channelId,
      userId: user.sub,
      username: user.username,
      isTyping: false,
    });
  });
}

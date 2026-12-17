import { FastifyPluginAsync } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { FriendService } from '../services/friend.service.js';
import { SendFriendRequestSchema, InviteFriendToChannelSchema } from '@kzzt/shared';
import { getIO } from '../socket/index.js';
import { db } from '../db/index.js';
import { users } from '../db/schema.js';
import { eq, sql } from 'drizzle-orm';
import { replyError } from '../config/publicError.js';

export const friendRoutes: FastifyPluginAsync = async (fastify) => {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  app.addHook('preHandler', fastify.authenticate);

  // Blocks: list, block, unblock
  app.get('/blocked', async (request, reply) => {
    try {
      return reply.send(await FriendService.getBlockedUsers(request.user.sub));
    } catch (err) {
      return replyError(reply, err, 500, 'Impossible de charger les utilisateurs bloqués.');
    }
  });

  app.post(
    '/block',
    {
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
      schema: { body: z.object({ userId: z.string().uuid() }) },
    },
    async (request, reply) => {
      try {
        const { hadFriendship } = await FriendService.blockUser(
          request.user.sub,
          request.body.userId,
        );
        const io = getIO();
        if (io) {
          io.to(`user:${request.user.sub}`).emit('friend:update', {
            type: 'BLOCKS_CHANGED',
            targetUserId: request.body.userId,
          });
          // The blocked person only sees the friendship disappear (like a friend removal)
          if (hadFriendship) {
            io.to(`user:${request.body.userId}`).emit('friend:update', {
              type: 'REMOVED',
              targetUserId: request.user.sub,
            });
          }
        }
        return reply.send({ success: true });
      } catch (err) {
        return replyError(reply, err, 400, 'Impossible de bloquer cet utilisateur.');
      }
    },
  );

  app.delete(
    '/block/:userId',
    {
      schema: { params: z.object({ userId: z.string().uuid() }) },
    },
    async (request, reply) => {
      try {
        await FriendService.unblockUser(request.user.sub, request.params.userId);
        getIO()?.to(`user:${request.user.sub}`).emit('friend:update', {
          type: 'BLOCKS_CHANGED',
          targetUserId: request.params.userId,
        });
        return reply.send({ success: true });
      } catch (err) {
        return replyError(reply, err, 400, 'Impossible de débloquer cet utilisateur.');
      }
    },
  );

  // List friends and pending requests
  app.get('/', async (request, reply) => {
    try {
      const friends = await FriendService.getFriends(request.user.sub);
      return reply.send(friends);
    } catch (err) {
      return replyError(reply, err, 500, 'Impossible de charger la liste d’amis.');
    }
  });

  // Send a friend request
  app.post(
    '/request',
    {
      schema: {
        body: SendFriendRequestSchema,
      },
    },
    async (request, reply) => {
      try {
        const result = await FriendService.sendFriendRequest(
          request.user.sub,
          request.body.username,
        );
        const io = getIO();
        if (io) {
          io.to(`user:${result.addresseeId}`).emit('friend:update', { type: 'REQUEST_RECEIVED' });
          io.to(`user:${result.requesterId}`).emit('friend:update', { type: 'REQUEST_RECEIVED' });
        }
        return reply.status(201).send(result);
      } catch (err) {
        return replyError(reply, err, 400, 'Erreur lors de l’envoi de la demande.');
      }
    },
  );

  // Accept a friend request
  app.put(
    '/:id/accept',
    {
      schema: {
        params: z.object({
          id: z.string().uuid(),
        }),
      },
    },
    async (request, reply) => {
      try {
        const result = await FriendService.acceptFriendRequest(request.user.sub, request.params.id);
        const io = getIO();
        if (io) {
          // Tell A (requesterId) that B (addresseeUser) accepted their request
          if (result.addresseeUser) {
            io.to(`user:${result.requesterId}`).emit('friend:update', {
              type: 'REQUEST_ACCEPTED',
              isRequester: true,
              newFriend: {
                id: result.addresseeUser.id,
                username: result.addresseeUser.username,
                discriminator: result.addresseeUser.discriminator,
                avatarUrl: result.addresseeUser.avatarUrl,
                status: 'ONLINE',
              },
            });
          }
          // Tell B (addresseeId)
          if (result.requesterUser) {
            io.to(`user:${result.addresseeId}`).emit('friend:update', {
              type: 'REQUEST_ACCEPTED',
              isRequester: false,
              newFriend: {
                id: result.requesterUser.id,
                username: result.requesterUser.username,
                discriminator: result.requesterUser.discriminator,
                avatarUrl: result.requesterUser.avatarUrl,
                status: 'ONLINE',
              },
            });
          }
        }
        return reply.send(result);
      } catch (err) {
        return replyError(reply, err, 400, 'Impossible d’accepter la demande.');
      }
    },
  );

  // Decline a request or remove a friend
  app.delete(
    '/:id',
    {
      schema: {
        params: z.object({
          id: z.string().uuid(),
        }),
      },
    },
    async (request, reply) => {
      try {
        const { otherUserId, currentUsername } = await FriendService.removeFriendship(
          request.user.sub,
          request.params.id,
        );
        const io = getIO();
        if (io) {
          io.to(`user:${request.user.sub}`).emit('friend:update', {
            type: 'REMOVED',
            targetUserId: otherUserId,
          });
          if (otherUserId) {
            io.to(`user:${otherUserId}`).emit('friend:update', {
              type: 'REMOVED',
              targetUserId: request.user.sub,
              username: currentUsername,
            });
          }
        }
        return reply.send({ success: true, message: 'Relation supprimée.' });
      } catch (err) {
        return replyError(reply, err, 400, 'Impossible de supprimer cette relation.');
      }
    },
  );

  // Invite a friend straight into a channel
  app.post(
    '/invite-to-channel',
    {
      schema: {
        body: InviteFriendToChannelSchema,
      },
    },
    async (request, reply) => {
      try {
        const result = await FriendService.inviteFriendToChannel(
          request.user.sub,
          request.body.friendId,
          request.body.channelId,
          request.body.serverId,
        );

        const io = getIO();
        if (io) {
          io.to(`user:${request.body.friendId}`).emit('friend:invite', {
            serverId: result.serverId,
            serverName: result.serverName,
            channelId: result.channelId,
            channelName: result.channelName,
            invitedBy: result.invitedBy,
            inviterId: request.user.sub,
            inviteCode: result.inviteCode,
          });
        }

        return reply.send(result);
      } catch (err) {
        return replyError(reply, err, 400, 'Impossible d’inviter cet ami.');
      }
    },
  );

  // List every active private conversation and the unread count
  app.get('/conversations', async (request, reply) => {
    try {
      const convos = await FriendService.getConversations(request.user.sub);
      return reply.send(convos);
    } catch (err) {
      return replyError(reply, err, 500, 'Impossible de charger les conversations.');
    }
  });

  // Mark a contact's messages as read
  app.put(
    '/:friendId/read',
    {
      schema: {
        params: z.object({
          friendId: z.string().uuid(),
        }),
      },
    },
    async (request, reply) => {
      try {
        await FriendService.markDirectMessagesAsRead(request.user.sub, request.params.friendId);
        return reply.send({ success: true });
      } catch (err) {
        return replyError(reply, err, 500, 'Impossible de marquer comme lu.');
      }
    },
  );

  // Hide a conversation for yourself only (the other person keeps their history)
  app.post(
    '/:friendId/hide-conversation',
    {
      schema: {
        params: z.object({
          friendId: z.string().uuid(),
        }),
      },
    },
    async (request, reply) => {
      if (request.params.friendId === request.user.sub) {
        return reply.status(400).send({ error: 'Discussion invalide.' });
      }
      try {
        await FriendService.hideConversation(request.user.sub, request.params.friendId);
        return reply.send({ success: true });
      } catch (err) {
        request.log.error({ err }, 'Masquage de discussion impossible');
        return reply.status(500).send({ error: 'Impossible de masquer la discussion.' });
      }
    },
  );

  // Permission to talk privately with a contact (conversation banner)
  app.get(
    '/:friendId/dm-permission',
    {
      schema: {
        params: z.object({
          friendId: z.string().uuid(),
        }),
      },
    },
    async (request, reply) => {
      return reply.send(
        await FriendService.getDmPermission(request.user.sub, request.params.friendId),
      );
    },
  );

  // Fetch the private message history with a friend or contact
  app.get(
    '/:friendId/messages',
    {
      schema: {
        params: z.object({
          friendId: z.string().uuid(),
        }),
        querystring: z.object({
          limit: z.coerce.number().min(1).max(100).default(50),
          before: z.string().uuid().optional(),
        }),
      },
    },
    async (request, reply) => {
      try {
        const targetUser = await db.query.users.findFirst({
          where: eq(users.id, request.params.friendId),
          columns: { id: true, username: true },
        });

        // Automatically mark the messages received from this contact as read (first page only)
        if (!request.query.before) {
          await FriendService.markDirectMessagesAsRead(request.user.sub, request.params.friendId);
        }

        const page = await FriendService.getDirectMessages(
          request.user.sub,
          request.params.friendId,
          request.query.limit,
          request.query.before,
        );
        reply.header('x-user-exists', targetUser ? 'true' : 'false');
        return reply.send({ ...page, userExists: !!targetUser });
      } catch (err) {
        return replyError(reply, err, 500, 'Impossible de charger les messages privés.');
      }
    },
  );

  // Purge the whole conversation with a contact
  app.delete(
    '/:friendId/messages',
    {
      schema: {
        params: z.object({
          friendId: z.string().uuid(),
        }),
      },
    },
    async (request, reply) => {
      try {
        await FriendService.purgeDirectMessages(request.user.sub, request.params.friendId);
        return reply.send({ success: true, message: 'Discussion purgée avec succès.' });
      } catch (err) {
        return replyError(reply, err, 500, 'Impossible de purger la discussion.');
      }
    },
  );

  // Check a list of users (detect deleted accounts and refresh profiles)
  app.post(
    '/validate-contacts',
    {
      schema: {
        body: z.object({
          userIds: z.array(z.string().uuid()),
        }),
      },
    },
    async (request, reply) => {
      try {
        const { userIds } = request.body;
        if (!userIds || userIds.length === 0) {
          return reply.send({ existingUserIds: [], deletedUserIds: [], users: [] });
        }
        const existingUsers = await db
          .select({
            id: users.id,
            username: users.username,
            discriminator: users.discriminator,
            avatarUrl: users.avatarUrl,
          })
          .from(users)
          .where(sql`${users.id} IN ${userIds} AND ${users.deletedAt} IS NULL`);

        const existingSet = new Set(existingUsers.map((u) => u.id));
        const deletedUserIds = userIds.filter((id) => !existingSet.has(id));

        return reply.send({
          existingUserIds: Array.from(existingSet),
          deletedUserIds,
          users: existingUsers,
        });
      } catch (err) {
        return replyError(reply, err, 500, 'Erreur lors de la vérification des contacts.');
      }
    },
  );

  // Contact card: join date, friendship, servers and friends in common
  app.get(
    '/profile/:userId',
    { schema: { params: z.object({ userId: z.string().uuid() }) } },
    async (request, reply) => {
      const profile = await FriendService.getProfileSummary(
        request.user.sub,
        request.params.userId,
      );
      if (!profile) return reply.status(404).send({ error: 'Profil introuvable.' });
      return reply.send(profile);
    },
  );

  // Get or generate your personal friend invitation link
  app.get('/invite', async (request, reply) => {
    try {
      const invite = await FriendService.getOrCreateFriendInvite(request.user.sub);
      return reply.send(invite);
    } catch (err) {
      return replyError(reply, err, 500, "Impossible de générer le lien d'invitation d'ami.");
    }
  });

  // Generate a new personal friend invitation link
  app.post('/invite/regenerate', async (request, reply) => {
    try {
      const invite = await FriendService.regenerateFriendInvite(request.user.sub);
      return reply.send(invite);
    } catch (err) {
      return replyError(reply, err, 500, "Impossible de régénérer le lien d'invitation.");
    }
  });

  // Accept a friend invitation link (for a signed-in user)
  app.post(
    '/invite/accept',
    {
      schema: {
        body: z.object({
          code: z.string().min(1),
        }),
      },
    },
    async (request, reply) => {
      try {
        const result = await FriendService.acceptFriendInvite(request.user.sub, request.body.code);
        return reply.send(result);
      } catch (err) {
        return replyError(reply, err, 400, "Impossible d'accepter cette invitation d'ami.");
      }
    },
  );
};

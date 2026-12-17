import { ServerAuditService, userLabel } from './server-audit.service.js';
import { isOwnUploadUrl } from './message-payload.js';
import { InvitePolicyService } from './invite-policy.service.js';
import crypto from 'crypto';
import { db, schema } from '../db/index.js';
import { eq, and, ne, desc, isNull } from 'drizzle-orm';
import {
  type CreateServerInput,
  type CreateChannelInput,
  type ServerBan,
  formatChannelName,
} from '@kzzt/shared';
import { AuthService } from './auth.service.js';
import { getIO, getUserPresence, evictUserFromServer } from '../socket/index.js';
import { MusicService } from './music.service.js';
import { UserError } from '../config/publicError.js';
import { currentLocale } from '../i18n/index.js';

/** A channel's name as displayed ("#general" or "🔊 Vocal") for the server log. */
// Anti-abuse caps: an account cannot fill the database with servers or channels
const MAX_OWNED_SERVERS = 10;
const MAX_CHANNELS_PER_SERVER = 50;

/** Broadcast to every server member, even if they are looking at another server (member count in the list). */
async function emitToServerMembers(
  serverId: string,
  event: 'server:member_joined' | 'server:member_left',
  data: unknown,
) {
  const io = getIO();
  if (!io) return;
  const members = await db
    .select({ userId: schema.serverMembers.userId })
    .from(schema.serverMembers)
    .where(eq(schema.serverMembers.serverId, serverId));
  if (members.length)
    (io.to(members.map((m) => `user:${m.userId}`)).emit as (ev: string, d: unknown) => boolean)(
      event,
      data,
    );
}

function channelLabel(channel: { name: string; type: string }) {
  return channel.type === 'VOICE' ? `🔊 ${channel.name}` : `#${channel.name}`;
}

export class ServerService {
  /**
   * Creates a new server, adds the creator as OWNER and creates the default #general channel
   */
  static async createServer(userId: string, input: CreateServerInput) {
    if (input.iconUrl && !isOwnUploadUrl(input.iconUrl))
      throw new UserError('Icône invalide : importez une image.');
    if (
      (await db.$count(schema.servers, eq(schema.servers.ownerId, userId))) >= MAX_OWNED_SERVERS
    ) {
      throw new UserError(`Limite atteinte : ${MAX_OWNED_SERVERS} serveurs créés au maximum.`);
    }
    const [newServer] = await db
      .insert(schema.servers)
      .values({
        name: input.name,
        description: input.description || null,
        iconUrl: input.iconUrl || null,
        ownerId: userId,
      })
      .returning();

    if (!newServer) {
      throw new UserError('Échec de la création du serveur');
    }

    // Add the creator as OWNER
    await db.insert(schema.serverMembers).values({
      serverId: newServer.id,
      userId: userId,
      role: 'OWNER',
    });

    // Create the default #general text channel and the default voice channel
    const [defaultTextChannel] = await db
      .insert(schema.channels)
      .values({
        serverId: newServer.id,
        name: 'general',
        type: 'TEXT',
        position: 0,
      })
      .returning();

    const [defaultVoiceChannel] = await db
      .insert(schema.channels)
      .values({
        serverId: newServer.id,
        name: currentLocale() === 'fr' ? 'salon-vocal' : 'voice',
        type: 'VOICE',
        position: 1,
      })
      .returning();

    return {
      ...newServer,
      channels: [defaultTextChannel, defaultVoiceChannel].filter(Boolean),
      membersCount: 1,
    };
  }

  /**
   * Fetches every server the user is a member of
   */
  static async getUserServers(userId: string) {
    const memberships = await db.query.serverMembers.findMany({
      where: eq(schema.serverMembers.userId, userId),
      with: {
        server: {
          with: {
            channels: true,
            members: {
              with: {
                user: {
                  columns: {
                    id: true,
                    username: true,
                    discriminator: true,
                    avatarUrl: true,
                    createdAt: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    return memberships.map((m) => {
      const s = m.server;
      return {
        id: s.id,
        name: s.name,
        description: s.description,
        iconUrl: s.iconUrl,
        ownerId: s.ownerId,
        channels: s.channels,
        membersCount: s.members.length,
        members: s.members.map((mem) => ({
          id: mem.id,
          serverId: mem.serverId,
          userId: mem.userId,
          role: mem.role,
          user: {
            ...mem.user,
            status: getUserPresence(mem.userId),
            createdAt: mem.user.createdAt.toISOString(),
          },
          joinedAt: mem.joinedAt.toISOString(),
        })),
        createdAt: s.createdAt.toISOString(),
      };
    });
  }

  /**
   * Fetches one server with its channels and members
   */
  static async getServerById(serverId: string, userId: string) {
    // Check membership
    const member = await db.query.serverMembers.findFirst({
      where: and(
        eq(schema.serverMembers.serverId, serverId),
        eq(schema.serverMembers.userId, userId),
      ),
    });

    if (!member) {
      throw new UserError('Accès refusé ou serveur introuvable');
    }

    const server = await db.query.servers.findFirst({
      where: eq(schema.servers.id, serverId),
      with: {
        channels: true,
        members: {
          with: {
            user: {
              columns: {
                id: true,
                username: true,
                discriminator: true,
                avatarUrl: true,
                createdAt: true,
              },
            },
          },
        },
      },
    });

    if (!server) {
      throw new UserError('Serveur introuvable');
    }

    return {
      id: server.id,
      name: server.name,
      description: server.description,
      iconUrl: server.iconUrl,
      ownerId: server.ownerId,
      channels: server.channels,
      membersCount: server.members.length,
      members: server.members.map((mem) => ({
        id: mem.id,
        serverId: mem.serverId,
        userId: mem.userId,
        role: mem.role,
        user: {
          ...mem.user,
          status: getUserPresence(mem.userId),
          createdAt: mem.user.createdAt.toISOString(),
        },
        joinedAt: mem.joinedAt.toISOString(),
      })),
      createdAt: server.createdAt.toISOString(),
    };
  }

  /**
   * Creates a new channel in a server (OWNER / ADMIN only)
   */
  static async createChannel(userId: string, serverId: string, input: CreateChannelInput) {
    const member = await db.query.serverMembers.findFirst({
      where: and(
        eq(schema.serverMembers.serverId, serverId),
        eq(schema.serverMembers.userId, userId),
      ),
    });

    if (!member || (member.role !== 'OWNER' && member.role !== 'ADMIN')) {
      throw new UserError('Permissions insuffisantes pour créer un canal');
    }
    if (
      (await db.$count(schema.channels, eq(schema.channels.serverId, serverId))) >=
      MAX_CHANNELS_PER_SERVER
    ) {
      throw new UserError(
        `Limite atteinte : ${MAX_CHANNELS_PER_SERVER} salons par serveur au maximum.`,
      );
    }

    const isText = input.type === 'TEXT';
    const channelName = isText
      ? formatChannelName(input.name).replace(/-+$/, '')
      : input.name.trim();

    const [channel] = await db
      .insert(schema.channels)
      .values({
        serverId,
        name: channelName,
        type: input.type,
      })
      .returning();

    if (!channel) {
      throw new UserError('Impossible de créer le canal');
    }

    await ServerAuditService.log(serverId, userId, 'CHANNEL_CREATED', channelLabel(channel), {
      type: channel.type === 'VOICE' ? 'vocal' : 'textuel',
    });
    return channel;
  }

  /**
   * Deletes a channel, with all its messages (server owner only:
   * admins can create and edit channels, not delete them)
   */
  static async deleteChannel(userId: string, channelId: string) {
    const channel = await db.query.channels.findFirst({
      where: eq(schema.channels.id, channelId),
    });

    if (!channel) {
      throw new UserError('Canal introuvable');
    }

    const server = await db.query.servers.findFirst({
      where: eq(schema.servers.id, channel.serverId),
      columns: { ownerId: true },
    });

    if (!server || server.ownerId !== userId) {
      throw new UserError('Seul le propriétaire du serveur peut supprimer un salon.');
    }

    await db.delete(schema.channels).where(eq(schema.channels.id, channelId));
    await ServerAuditService.log(
      channel.serverId,
      userId,
      'CHANNEL_DELETED',
      channelLabel(channel),
    );
    return { success: true, message: 'Canal supprimé avec succès', serverId: channel.serverId };
  }

  /**
   * Creates or fetches a short invitation link for a server (valid 24 hours by default)
   */
  static async createInvite(userId: string, serverId: string, maxUses = 0, expiresInHours = 24) {
    const member = await db.query.serverMembers.findFirst({
      where: and(
        eq(schema.serverMembers.serverId, serverId),
        eq(schema.serverMembers.userId, userId),
      ),
    });

    if (!member) {
      throw new UserError("Vous n'êtes pas membre de ce serveur");
    }

    // Reuse an existing active invitation if there is one (not expired)
    const existing = await db.query.serverInvites.findFirst({
      where: and(
        eq(schema.serverInvites.serverId, serverId),
        eq(schema.serverInvites.creatorId, userId),
      ),
    });

    if (
      existing &&
      existing.expiresAt &&
      existing.expiresAt > new Date() &&
      (!existing.maxUses || existing.maxUses === 0 || existing.uses < existing.maxUses)
    ) {
      return {
        code: existing.code,
        serverId: existing.serverId,
        creatorId: existing.creatorId,
        uses: existing.uses,
        expiresAt: existing.expiresAt.toISOString(),
        quota: await InvitePolicyService.getQuota(userId),
      };
    }

    // Generate a secure short code (7 characters, e.g. hTKzmak)
    const code = crypto.randomBytes(5).toString('base64url').slice(0, 7);
    const expiresAt = new Date(Date.now() + expiresInHours * 60 * 60 * 1000); // 24 heures

    const [invite] = await db
      .insert(schema.serverInvites)
      .values({
        code,
        serverId,
        creatorId: userId,
        maxUses,
        expiresAt,
      })
      .returning();

    if (!invite) {
      throw new UserError("Échec de la création du lien d'invitation");
    }

    return {
      code: invite.code,
      serverId: invite.serverId,
      creatorId: invite.creatorId,
      uses: invite.uses,
      expiresAt: invite.expiresAt ? invite.expiresAt.toISOString() : null,
      quota: await InvitePolicyService.getQuota(userId),
    };
  }

  /**
   * Resolves an invitation and returns the server info without joining
   */
  static async getInvite(rawCode: string, currentUserId?: string) {
    const cleanCode = rawCode
      .trim()
      .replace(/^https?:\/\/[^/]+\/(?:invite\/)?/, '')
      .replace(/^https?:\/\/discord\.gg\//, '');

    const invite = await db.query.serverInvites.findFirst({
      where: eq(schema.serverInvites.code, cleanCode),
      with: {
        server: {
          with: {
            members: true,
          },
        },
      },
    });

    if (!invite) {
      const friendInvite = await db.query.friendInvites.findFirst({
        where: eq(schema.friendInvites.code, cleanCode),
        with: {
          user: true,
        },
      });

      if (friendInvite) {
        if (friendInvite.expiresAt && friendInvite.expiresAt < new Date()) {
          throw new UserError('Cette invitation a expiré');
        }
        return {
          code: friendInvite.code,
          type: 'FRIEND' as const,
          user: {
            id: friendInvite.user.id,
            username: friendInvite.user.username,
            discriminator: friendInvite.user.discriminator,
            avatarUrl: friendInvite.user.avatarUrl,
          },
          inviterName: friendInvite.user.username,
          serverName: `Ami(e) direct : @${friendInvite.user.username}`,
          expiresAt: friendInvite.expiresAt ? friendInvite.expiresAt.toISOString() : null,
          uses: friendInvite.uses,
        };
      }

      throw new UserError("Lien ou code d'invitation introuvable");
    }

    if (invite.expiresAt && invite.expiresAt < new Date()) {
      throw new UserError('Cette invitation a expiré');
    }

    if (invite.maxUses && invite.maxUses > 0 && invite.uses >= invite.maxUses) {
      throw new UserError("Cette invitation a atteint son nombre maximal d'utilisations");
    }

    let isMember = false;
    if (currentUserId) {
      const membership = await db.query.serverMembers.findFirst({
        where: and(
          eq(schema.serverMembers.serverId, invite.serverId),
          eq(schema.serverMembers.userId, currentUserId),
        ),
      });
      isMember = !!membership;
    }

    return {
      code: invite.code,
      server: {
        id: invite.server.id,
        name: invite.server.name,
        description: invite.server.description,
        iconUrl: invite.server.iconUrl,
        membersCount: invite.server.members.length,
      },
      isMember,
      expiresAt: invite.expiresAt ? invite.expiresAt.toISOString() : null,
    };
  }

  /**
   * Lets a user join a server through its invitation code or link
   */
  static async joinServerByInvite(userId: string, rawCode: string) {
    const cleanCode = rawCode
      .trim()
      .replace(/^https?:\/\/[^/]+\/(?:invite\/)?/, '')
      .replace(/^https?:\/\/discord\.gg\//, '');

    const invite = await db.query.serverInvites.findFirst({
      where: eq(schema.serverInvites.code, cleanCode),
      with: {
        server: {
          with: {
            channels: true,
            members: true,
          },
        },
      },
    });

    if (!invite) {
      // Check whether it is a direct friend invitation
      const friendInvite = await db.query.friendInvites.findFirst({
        where: eq(schema.friendInvites.code, cleanCode),
      });
      if (friendInvite) {
        const { FriendService } = await import('./friend.service.js');
        const res = await FriendService.acceptFriendInvite(userId, cleanCode);
        return {
          type: 'FRIEND',
          isFriend: true,
          friend: res.friend,
        };
      }
      throw new UserError("Code ou lien d'invitation invalide");
    }

    if (invite.expiresAt && invite.expiresAt < new Date()) {
      throw new UserError("Ce lien d'invitation a expiré");
    }

    if (invite.maxUses && invite.maxUses > 0 && invite.uses >= invite.maxUses) {
      throw new UserError(
        "Ce lien d'invitation n'est plus valide (limite d'utilisations atteinte)",
      );
    }

    if (await this.isBanned(invite.serverId, userId)) {
      throw new UserError('Vous avez été banni de ce serveur.');
    }

    // Check whether the user is already a member
    const existingMember = await db.query.serverMembers.findFirst({
      where: and(
        eq(schema.serverMembers.serverId, invite.serverId),
        eq(schema.serverMembers.userId, userId),
      ),
    });

    if (!existingMember) {
      // Add the member
      const [insertedMember] = await db
        .insert(schema.serverMembers)
        .values({
          serverId: invite.serverId,
          userId,
          role: 'MEMBER',
        })
        .returning();

      // Increment the use count
      await db
        .update(schema.serverInvites)
        .set({ uses: invite.uses + 1 })
        .where(eq(schema.serverInvites.id, invite.id));

      try {
        const memberUser = await AuthService.getUserById(userId);
        if (memberUser) {
          const formattedMember = {
            id: insertedMember?.id || crypto.randomUUID(),
            serverId: invite.serverId,
            userId,
            role: 'MEMBER' as const,
            user: {
              id: memberUser.id,
              username: memberUser.username,
              discriminator: memberUser.discriminator || '0001',
              avatarUrl: memberUser.avatarUrl || null,
              status: getUserPresence(userId),
              createdAt: memberUser.createdAt,
            },
            joinedAt: (insertedMember?.joinedAt
              ? new Date(insertedMember.joinedAt)
              : new Date()
            ).toISOString(),
          };

          await emitToServerMembers(invite.serverId, 'server:member_joined', {
            serverId: invite.serverId,
            member: formattedMember,
          });
        }
      } catch (broadcastErr) {
        console.warn('Erreur lors du broadcast du nouveau membre:', broadcastErr);
      }
    }

    // Return the full server with its channels
    return this.getServerById(invite.serverId, userId);
  }

  /**
   * Edits a server (OWNER only)
   */
  static async updateServer(
    userId: string,
    serverId: string,
    input: { name?: string; description?: string | null; iconUrl?: string | null },
  ) {
    const server = await db.query.servers.findFirst({
      where: eq(schema.servers.id, serverId),
    });

    if (!server) {
      throw new UserError('Serveur introuvable');
    }

    if (server.ownerId !== userId) {
      throw new UserError('Seul le propriétaire peut modifier ce serveur');
    }

    const updates: any = { updatedAt: new Date() };
    if (input.name !== undefined && input.name.trim()) updates.name = input.name.trim();
    if (input.description !== undefined) updates.description = input.description;
    if (input.iconUrl !== undefined) {
      // New icon: a file uploaded to KZZT, never an external URL
      if (input.iconUrl && input.iconUrl !== server.iconUrl && !isOwnUploadUrl(input.iconUrl)) {
        throw new UserError('Icône invalide : importez une image.');
      }
      updates.iconUrl = input.iconUrl;
    }

    await db.update(schema.servers).set(updates).where(eq(schema.servers.id, serverId));

    const changed: string[] = [];
    if (updates.name !== undefined && updates.name !== server.name) changed.push('nom');
    if (updates.description !== undefined && updates.description !== server.description)
      changed.push('description');
    if (updates.iconUrl !== undefined && updates.iconUrl !== server.iconUrl) changed.push('icône');
    if (changed.length) {
      await ServerAuditService.log(
        serverId,
        userId,
        'SERVER_UPDATED',
        updates.name ?? server.name,
        { modifié: changed.join(', ') },
      );
    }
    return this.getServerById(serverId, userId);
  }

  /**
   * Permanently deletes a server (OWNER only)
   */
  static async deleteServer(userId: string, serverId: string) {
    const server = await db.query.servers.findFirst({
      where: eq(schema.servers.id, serverId),
      with: {
        members: {
          columns: {
            userId: true,
          },
        },
      },
    });

    if (!server) {
      throw new UserError('Serveur introuvable');
    }

    if (server.ownerId !== userId) {
      throw new UserError('Seul le propriétaire peut supprimer ce serveur');
    }

    const memberUserIds = (server.members || []).map((m) => m.userId);
    const serverName = server.name;

    await db.delete(schema.servers).where(eq(schema.servers.id, serverId));
    return { success: true, serverId, serverName, memberUserIds };
  }

  /**
   * Leaves a server (non-owner members only)
   */
  static async leaveServer(userId: string, serverId: string) {
    const server = await db.query.servers.findFirst({
      where: eq(schema.servers.id, serverId),
    });

    if (!server) {
      throw new UserError('Serveur introuvable');
    }

    if (server.ownerId === userId) {
      throw new UserError(
        'Le propriétaire ne peut pas quitter son propre serveur. Transférez la propriété ou supprimez-le.',
      );
    }

    const member = await db.query.serverMembers.findFirst({
      where: and(
        eq(schema.serverMembers.serverId, serverId),
        eq(schema.serverMembers.userId, userId),
      ),
    });

    if (!member) {
      throw new UserError("Vous n'êtes pas membre de ce serveur");
    }

    const memberUser = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
    });

    await db
      .delete(schema.serverMembers)
      .where(
        and(eq(schema.serverMembers.serverId, serverId), eq(schema.serverMembers.userId, userId)),
      );

    // Like a kick: no more messages, voice or music from this server on their open connections
    const channels = await db
      .select({ id: schema.channels.id })
      .from(schema.channels)
      .where(eq(schema.channels.serverId, serverId));
    evictUserFromServer(
      userId,
      serverId,
      channels.map((c) => c.id),
    );

    try {
      await emitToServerMembers(serverId, 'server:member_left', {
        serverId,
        userId,
        username: memberUser?.username,
      });
    } catch (broadcastErr) {
      console.warn('Erreur lors du broadcast du départ de membre:', broadcastErr);
    }

    return { success: true, serverId };
  }

  /**
   * Edits a channel (name, type, music, slow mode) (OWNER / ADMIN only)
   */
  static async updateChannel(
    userId: string,
    channelId: string,
    input: {
      name?: string;
      type?: 'TEXT' | 'VOICE';
      musicEnabled?: boolean;
      slowmodeSeconds?: number;
    },
  ) {
    const channel = await db.query.channels.findFirst({
      where: eq(schema.channels.id, channelId),
    });

    if (!channel) {
      throw new UserError('Canal introuvable');
    }

    const member = await db.query.serverMembers.findFirst({
      where: and(
        eq(schema.serverMembers.serverId, channel.serverId),
        eq(schema.serverMembers.userId, userId),
      ),
    });

    if (!member || (member.role !== 'OWNER' && member.role !== 'ADMIN')) {
      throw new UserError('Permissions insuffisantes pour modifier ce canal');
    }

    const updates: any = {};
    const effectiveType = input.type !== undefined ? input.type : channel.type;
    if (input.name !== undefined && input.name.trim()) {
      updates.name =
        effectiveType === 'TEXT'
          ? formatChannelName(input.name).replace(/-+$/, '')
          : input.name.trim();
    }
    if (input.type !== undefined) {
      updates.type = input.type;
    }
    // Slow mode: text channels only, like the music
    const slowmodeSeconds =
      effectiveType === 'TEXT' ? (input.slowmodeSeconds ?? channel.slowmodeSeconds) : 0;
    if (slowmodeSeconds !== channel.slowmodeSeconds) {
      updates.slowmodeSeconds = slowmodeSeconds;
    }
    // Shared music: text channels only; a channel switched to voice loses it
    const musicEnabled =
      effectiveType === 'TEXT' ? (input.musicEnabled ?? channel.musicEnabled) : false;

    const updated = await db.transaction(async (tx) => {
      if (musicEnabled !== channel.musicEnabled) {
        await MusicService.setEnabled(tx, channelId, userId, musicEnabled);
      }
      if (!Object.keys(updates).length) {
        const [row] = await tx
          .select()
          .from(schema.channels)
          .where(eq(schema.channels.id, channelId));
        return row;
      }
      const [row] = await tx
        .update(schema.channels)
        .set(updates)
        .where(eq(schema.channels.id, channelId))
        .returning();
      return row;
    });

    if (updated) {
      const details: Record<string, string> = {};
      if (updated.name !== channel.name) details['ancien nom'] = channelLabel(channel);
      if (updated.type !== channel.type)
        details.type = updated.type === 'VOICE' ? 'vocal' : 'textuel';
      if (updated.musicEnabled !== channel.musicEnabled)
        details.musique = updated.musicEnabled ? 'activée' : 'désactivée';
      if (updated.slowmodeSeconds !== channel.slowmodeSeconds)
        details['mode lent'] = updated.slowmodeSeconds
          ? `${updated.slowmodeSeconds} s`
          : 'désactivé';
      if (Object.keys(details).length) {
        await ServerAuditService.log(
          channel.serverId,
          userId,
          'CHANNEL_UPDATED',
          channelLabel(updated),
          details,
        );
      }

      // Every member sees the new name and settings without reloading
      const io = getIO();
      if (io) {
        for (const memberId of await this.getMemberUserIds(channel.serverId)) {
          io.to(`user:${memberId}`).emit('channel:updated', {
            ...updated,
            createdAt: updated.createdAt.toISOString(),
          });
        }
      }
    }
    return updated;
  }

  // ===================== Server moderation =====================

  static async isBanned(serverId: string, userId: string): Promise<boolean> {
    const ban = await db.query.serverBans.findFirst({
      where: and(eq(schema.serverBans.serverId, serverId), eq(schema.serverBans.userId, userId)),
      columns: { id: true },
    });
    return Boolean(ban);
  }

  /** The user's effective role on the server (the owner is always OWNER). */
  private static async getRole(serverId: string, userId: string, ownerId: string) {
    if (userId === ownerId) return 'OWNER' as const;
    const member = await db.query.serverMembers.findFirst({
      where: and(
        eq(schema.serverMembers.serverId, serverId),
        eq(schema.serverMembers.userId, userId),
      ),
      columns: { role: true },
    });
    return member?.role ?? null;
  }

  /**
   * Checks that actorId can moderate targetId: the owner over everyone, an admin over plain
   * members only; nobody can target the owner or themselves.
   */
  private static async assertCanModerate(actorId: string, serverId: string, targetId: string) {
    const server = await db.query.servers.findFirst({ where: eq(schema.servers.id, serverId) });
    if (!server) throw new UserError('Serveur introuvable');
    if (actorId === targetId)
      throw new UserError('Vous ne pouvez pas vous appliquer cette action.');

    const actorRole = await this.getRole(serverId, actorId, server.ownerId);
    if (actorRole !== 'OWNER' && actorRole !== 'ADMIN') {
      throw new UserError('Permissions insuffisantes pour modérer ce serveur.');
    }
    if (targetId === server.ownerId) {
      throw new UserError('Le propriétaire du serveur ne peut pas être modéré.');
    }
    const targetRole = await this.getRole(serverId, targetId, server.ownerId);
    if (actorRole === 'ADMIN' && targetRole === 'ADMIN') {
      throw new UserError('Seul le propriétaire peut exclure ou bannir un admin.');
    }
    return { server, actorRole, targetRole };
  }

  private static async getMemberUserIds(serverId: string): Promise<string[]> {
    const rows = await db
      .select({ userId: schema.serverMembers.userId })
      .from(schema.serverMembers)
      .where(eq(schema.serverMembers.serverId, serverId));
    return rows.map((r) => r.userId);
  }

  /** Removes a member (kick or ban) and notifies everyone in real time. */
  private static async removeMember(
    server: { id: string; name: string },
    targetId: string,
    reason: 'KICKED' | 'BANNED',
  ) {
    const removed = await db
      .delete(schema.serverMembers)
      .where(
        and(
          eq(schema.serverMembers.serverId, server.id),
          eq(schema.serverMembers.userId, targetId),
        ),
      )
      .returning({ id: schema.serverMembers.id });

    const channels = await db
      .select({ id: schema.channels.id })
      .from(schema.channels)
      .where(eq(schema.channels.serverId, server.id));
    evictUserFromServer(
      targetId,
      server.id,
      channels.map((c) => c.id),
    );

    const io = getIO();
    if (io) {
      const target = await db.query.users.findFirst({
        where: eq(schema.users.id, targetId),
        columns: { username: true },
      });
      if (removed.length) {
        for (const memberId of await this.getMemberUserIds(server.id)) {
          io.to(`user:${memberId}`).emit('server:member_left', {
            serverId: server.id,
            userId: targetId,
            username: target?.username,
          });
        }
      }
      io.to(`user:${targetId}`).emit('server:removed', {
        serverId: server.id,
        serverName: server.name,
        reason,
      });
    }
    return { wasMember: removed.length > 0 };
  }

  /** Appoints or removes an admin (owner only). */
  static async updateMemberRole(
    actorId: string,
    serverId: string,
    targetId: string,
    role: 'ADMIN' | 'MEMBER',
  ) {
    const server = await db.query.servers.findFirst({ where: eq(schema.servers.id, serverId) });
    if (!server) throw new UserError('Serveur introuvable');
    if (server.ownerId !== actorId)
      throw new UserError('Seul le propriétaire peut modifier les rôles.');
    if (targetId === actorId) throw new UserError('Vous ne pouvez pas modifier votre propre rôle.');

    const [updated] = await db
      .update(schema.serverMembers)
      .set({ role })
      .where(
        and(
          eq(schema.serverMembers.serverId, serverId),
          eq(schema.serverMembers.userId, targetId),
          ne(schema.serverMembers.role, 'OWNER'),
        ),
      )
      .returning({ id: schema.serverMembers.id });
    if (!updated) throw new UserError("Ce membre n'appartient pas à ce serveur.");
    await ServerAuditService.log(serverId, actorId, 'ROLE_UPDATED', await userLabel(targetId), {
      rôle: role === 'ADMIN' ? 'admin' : 'membre',
    });

    const io = getIO();
    if (io) {
      for (const memberId of await this.getMemberUserIds(serverId)) {
        io.to(`user:${memberId}`).emit('server:member_role_updated', {
          serverId,
          serverName: server.name,
          userId: targetId,
          role,
        });
      }
    }
    return { success: true, role };
  }

  static async kickMember(actorId: string, serverId: string, targetId: string) {
    const { server } = await this.assertCanModerate(actorId, serverId, targetId);
    const label = await userLabel(targetId);
    const { wasMember } = await this.removeMember(server, targetId, 'KICKED');
    if (!wasMember) throw new UserError("Ce membre n'appartient pas à ce serveur.");
    await ServerAuditService.log(serverId, actorId, 'MEMBER_KICKED', label);
    return { success: true };
  }

  static async banMember(
    actorId: string,
    serverId: string,
    targetId: string,
    reason?: string | null,
  ) {
    const { server } = await this.assertCanModerate(actorId, serverId, targetId);
    const target = await db.query.users.findFirst({
      where: and(eq(schema.users.id, targetId), isNull(schema.users.deletedAt)),
      columns: { id: true },
    });
    if (!target) throw new UserError('Utilisateur introuvable.');

    await db
      .insert(schema.serverBans)
      .values({ serverId, userId: targetId, bannedBy: actorId, reason: reason?.trim() || null })
      .onConflictDoNothing();
    await this.removeMember(server, targetId, 'BANNED');
    await ServerAuditService.log(
      serverId,
      actorId,
      'MEMBER_BANNED',
      await userLabel(targetId),
      reason?.trim() ? { motif: reason.trim().slice(0, 255) } : null,
    );
    return { success: true };
  }

  private static async assertModerator(actorId: string, serverId: string) {
    const server = await db.query.servers.findFirst({ where: eq(schema.servers.id, serverId) });
    if (!server) throw new UserError('Serveur introuvable');
    const role = await this.getRole(serverId, actorId, server.ownerId);
    if (role !== 'OWNER' && role !== 'ADMIN')
      throw new UserError('Permissions insuffisantes pour modérer ce serveur.');
    return server;
  }

  static async unbanMember(actorId: string, serverId: string, targetId: string) {
    await this.assertModerator(actorId, serverId);
    const removed = await db
      .delete(schema.serverBans)
      .where(and(eq(schema.serverBans.serverId, serverId), eq(schema.serverBans.userId, targetId)))
      .returning({ id: schema.serverBans.id });
    if (removed.length)
      await ServerAuditService.log(serverId, actorId, 'MEMBER_UNBANNED', await userLabel(targetId));
    return { success: true };
  }

  static async listBans(actorId: string, serverId: string): Promise<ServerBan[]> {
    await this.assertModerator(actorId, serverId);
    const rows = await db
      .select({
        userId: schema.serverBans.userId,
        username: schema.users.username,
        discriminator: schema.users.discriminator,
        avatarUrl: schema.users.avatarUrl,
        reason: schema.serverBans.reason,
        bannedAt: schema.serverBans.createdAt,
      })
      .from(schema.serverBans)
      .innerJoin(schema.users, eq(schema.serverBans.userId, schema.users.id))
      .where(eq(schema.serverBans.serverId, serverId))
      .orderBy(desc(schema.serverBans.createdAt));
    return rows.map((r) => ({ ...r, bannedAt: r.bannedAt.toISOString() }));
  }
}

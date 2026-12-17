import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { db, schema } from '../db/index.js';
import {
  users,
  refreshTokens,
  emailVerificationTokens,
  passwordResetTokens,
  servers,
  serverMembers,
  channels,
  messages,
  messageAttachments,
  friendships,
  directMessages,
  serverInvites,
  friendInvites,
  userBlocks,
  reports,
  twoFactorBackupCodes,
} from '../db/schema.js';
import { eq, or, and, ne, inArray, asc } from 'drizzle-orm';
import { env } from '../config/env.js';
import { AuthService } from './auth.service.js';
import { MailService } from './mail.service.js';
import { SessionService } from './session.service.js';
import { getIO, getContactIds, emitToContacts } from '../socket/index.js';
import { UserError } from '../config/publicError.js';
import { translate } from '../i18n/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const uploadsDir = path.resolve(__dirname, '../../uploads');

/** Name shown instead of the author of a deleted account's messages. */
// Stored as the deleted account's name: in the instance language
export const DELETED_USER_NAME = translate('UTILISATEUR SUPPRIMÉ', env.DEFAULT_LOCALE);

/**
 * Account management under the GDPR: personal data export (right of access and portability)
 * and account deletion (right to erasure).
 */
export class AccountService {
  /** Absolute URL of an uploaded file (/uploads/... paths are relative to the public domain). */
  private static absoluteUrl(url: string | null | undefined): string | null {
    if (!url) return null;
    if (url.startsWith('/')) return `${env.CLIENT_URL.replace(/\/$/, '')}${url}`;
    return url;
  }

  private static userTag(user: { username: string; discriminator: string } | undefined): string {
    return user ? `${user.username}#${user.discriminator}` : 'inconnu';
  }

  /**
   * Gathers all the data tied to the account in a readable JSON object.
   * Other users' data is limited to their username (never their email).
   */
  static async exportUserData(userId: string) {
    const user = await db.query.users.findFirst({ where: eq(users.id, userId) });
    if (!user) {
      throw new UserError('Utilisateur introuvable.');
    }

    // Servers the user is a member of
    const memberships = await db
      .select({
        serverId: servers.id,
        serverName: servers.name,
        ownerId: servers.ownerId,
        role: serverMembers.role,
        joinedAt: serverMembers.joinedAt,
      })
      .from(serverMembers)
      .innerJoin(servers, eq(serverMembers.serverId, servers.id))
      .where(eq(serverMembers.userId, userId))
      .orderBy(asc(serverMembers.joinedAt));

    // Friendships (both directions)
    const friendRows = await db
      .select()
      .from(friendships)
      .where(or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId)));

    // Private messages sent and received
    const dmRows = await db
      .select()
      .from(directMessages)
      .where(or(eq(directMessages.senderId, userId), eq(directMessages.recipientId, userId)))
      .orderBy(asc(directMessages.createdAt));

    // Usernames of the other users mentioned (friends, DM partners)
    const otherIds = new Set<string>();
    for (const f of friendRows)
      otherIds.add(f.requesterId === userId ? f.addresseeId : f.requesterId);
    for (const dm of dmRows) otherIds.add(dm.senderId === userId ? dm.recipientId : dm.senderId);
    const others = otherIds.size
      ? await db
          .select({ id: users.id, username: users.username, discriminator: users.discriminator })
          .from(users)
          .where(inArray(users.id, [...otherIds]))
      : [];
    const otherById = new Map(others.map((o) => [o.id, o]));

    // Messages posted in channels
    const channelMessages = await db
      .select({
        id: messages.id,
        content: messages.content,
        replyTo: messages.replyTo,
        poll: messages.poll,
        createdAt: messages.createdAt,
        updatedAt: messages.updatedAt,
        channelName: channels.name,
        serverName: servers.name,
      })
      .from(messages)
      .innerJoin(channels, eq(messages.channelId, channels.id))
      .innerJoin(servers, eq(channels.serverId, servers.id))
      .where(eq(messages.authorId, userId))
      .orderBy(asc(messages.createdAt));

    const attachmentRows = channelMessages.length
      ? await db
          .select()
          .from(messageAttachments)
          .where(
            inArray(
              messageAttachments.messageId,
              channelMessages.map((m) => m.id),
            ),
          )
      : [];
    const attachmentsByMessage = new Map<string, typeof attachmentRows>();
    for (const a of attachmentRows) {
      const list = attachmentsByMessage.get(a.messageId) ?? [];
      list.push(a);
      attachmentsByMessage.set(a.messageId, list);
    }

    // Blocked users
    const blockedRows = await db
      .select({
        username: users.username,
        discriminator: users.discriminator,
        blockedAt: userBlocks.createdAt,
      })
      .from(userBlocks)
      .innerJoin(users, eq(userBlocks.blockedId, users.id))
      .where(eq(userBlocks.blockerId, userId));

    // Reports sent by the user
    const feedbackRows = await db
      .select({
        type: schema.feedback.type,
        message: schema.feedback.message,
        context: schema.feedback.context,
        createdAt: schema.feedback.createdAt,
        reply: schema.feedback.reply,
      })
      .from(schema.feedback)
      .where(eq(schema.feedback.userId, userId));
    const reportRows = await db
      .select({
        targetType: reports.targetType,
        reason: reports.reason,
        details: reports.details,
        status: reports.status,
        createdAt: reports.createdAt,
      })
      .from(reports)
      .where(eq(reports.reporterId, userId));

    // Invitations created by the user
    const serverInviteRows = await db
      .select({
        code: serverInvites.code,
        serverName: servers.name,
        uses: serverInvites.uses,
        maxUses: serverInvites.maxUses,
        expiresAt: serverInvites.expiresAt,
        createdAt: serverInvites.createdAt,
      })
      .from(serverInvites)
      .innerJoin(servers, eq(serverInvites.serverId, servers.id))
      .where(eq(serverInvites.creatorId, userId));
    const friendInviteRows = await db
      .select({
        code: friendInvites.code,
        uses: friendInvites.uses,
        maxUses: friendInvites.maxUses,
        expiresAt: friendInvites.expiresAt,
        createdAt: friendInvites.createdAt,
      })
      .from(friendInvites)
      .where(eq(friendInvites.userId, userId));

    const arenaBot = await db.query.arenaBots.findFirst({
      where: eq(schema.arenaBots.userId, userId),
    });
    const steamAccount = await db.query.steamAccounts.findFirst({
      where: eq(schema.steamAccounts.userId, userId),
    });
    const steamGames = await db.query.userSteamGames.findMany({
      where: eq(schema.userSteamGames.userId, userId),
      columns: { appId: true, name: true, playtimeMinutes: true },
    });
    // Last visit of each channel ("Pendant ton absence" summary)
    const channelVisits = await db.query.channelVisits.findMany({
      where: eq(schema.channelVisits.userId, userId),
      columns: { channelId: true, lastSeenAt: true },
    });

    return {
      format: 'kzzt-export',
      formatVersion: 1,
      generatedAt: new Date().toISOString(),
      account: {
        id: user.id,
        username: user.username,
        discriminator: user.discriminator,
        email: user.email,
        emailVerified: user.emailVerified,
        isAdmin: user.isAdmin,
        avatarUrl: this.absoluteUrl(user.avatarUrl),
        cosmetics: user.cosmetics,
        stealthKeyConfigured: Boolean(user.stealthKeyHash),
        twoFactorEnabledAt: user.twoFactorEnabledAt,
        knownDevices: user.knownDevices,
        dmPolicy: user.dmPolicy,
        legalAcceptance: user.legalAcceptedVersion
          ? { version: user.legalAcceptedVersion, acceptedAt: user.legalAcceptedAt }
          : null,
        suspension: user.suspendedAt
          ? {
              suspendedAt: user.suspendedAt,
              suspendedUntil: user.suspendedUntil,
              reason: user.suspensionReason,
            }
          : null,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      },
      arenaBot: arenaBot
        ? {
            name: arenaBot.name,
            stats: arenaBot.stats,
            skill: arenaBot.skill,
            look: arenaBot.look,
            wins: arenaBot.wins,
            fights: arenaBot.fights,
            skinWins: arenaBot.skinWins,
            createdAt: arenaBot.createdAt,
            updatedAt: arenaBot.updatedAt,
          }
        : null,
      channelVisits,
      // Signed-in devices (label and dates only)
      sessions: await SessionService.list(userId, null),
      steam: steamAccount
        ? {
            steamId: steamAccount.steamId,
            personaName: steamAccount.personaName,
            shareLibrary: steamAccount.shareLibrary,
            sharePlaying: steamAccount.sharePlaying,
            linkedAt: steamAccount.linkedAt,
            gamesSyncedAt: steamAccount.gamesSyncedAt,
            games: steamGames,
          }
        : null,
      servers: memberships.map((m) => ({
        id: m.serverId,
        name: m.serverName,
        role: m.role,
        isOwner: m.ownerId === userId,
        joinedAt: m.joinedAt,
      })),
      friends: friendRows.map((f) => {
        const otherId = f.requesterId === userId ? f.addresseeId : f.requesterId;
        return {
          user: this.userTag(otherById.get(otherId)),
          status: f.status,
          direction: f.requesterId === userId ? 'sent' : 'received',
          createdAt: f.createdAt,
          updatedAt: f.updatedAt,
        };
      }),
      channelMessages: channelMessages.map((m) => ({
        id: m.id,
        server: m.serverName,
        channel: m.channelName,
        content: m.content,
        replyTo: m.replyTo ?? null,
        poll: m.poll ?? null,
        attachments: (attachmentsByMessage.get(m.id) ?? []).map((a) => ({
          filename: a.filename,
          url: this.absoluteUrl(a.url),
          size: a.fileSize,
          mimeType: a.mimeType,
        })),
        createdAt: m.createdAt,
        editedAt: m.updatedAt ?? null,
      })),
      directMessages: dmRows.map((dm) => {
        const sent = dm.senderId === userId;
        return {
          id: dm.id,
          direction: sent ? 'sent' : 'received',
          with: this.userTag(otherById.get(sent ? dm.recipientId : dm.senderId)),
          content: dm.content,
          replyTo: dm.replyTo ?? null,
          poll: dm.poll ?? null,
          attachments: (Array.isArray(dm.attachments) ? dm.attachments : []).map((a: any) => ({
            ...a,
            url: this.absoluteUrl(a?.url),
          })),
          createdAt: dm.createdAt,
        };
      }),
      reportsFiled: reportRows,
      feedbackSent: feedbackRows,
      blockedUsers: blockedRows.map((b) => ({ user: this.userTag(b), blockedAt: b.blockedAt })),
      invites: {
        servers: serverInviteRows,
        friends: friendInviteRows,
      },
    };
  }

  /**
   * Deletes all of an account's messages (spam, a wave of content): channel messages and sent
   * private messages, with their files. The account itself is untouched.
   */
  static async purgeMessages(
    userId: string,
  ): Promise<{ channelMessages: number; directMessages: number }> {
    const files = await db
      .select({ url: messageAttachments.url })
      .from(messageAttachments)
      .innerJoin(messages, eq(messageAttachments.messageId, messages.id))
      .where(eq(messages.authorId, userId));
    const deleted = await db
      .delete(messages)
      .where(eq(messages.authorId, userId))
      .returning({ id: messages.id, channelId: messages.channelId });
    const dms = await db
      .delete(directMessages)
      .where(eq(directMessages.senderId, userId))
      .returning({
        id: directMessages.id,
        recipientId: directMessages.recipientId,
        attachments: directMessages.attachments,
      });

    const urls = [
      ...files.map((f) => f.url),
      ...dms.flatMap((dm) =>
        (Array.isArray(dm.attachments) ? dm.attachments : []).map((a: any) => a?.url),
      ),
    ];
    await Promise.all(urls.map((url) => this.removeUploadedFile(url)));

    const io = getIO();
    for (const m of deleted)
      io?.to(`channel:${m.channelId}`).emit('message:deleted', {
        channelId: m.channelId,
        messageId: m.id,
      });
    for (const dm of dms) {
      io?.to(`user:${userId}`).emit('dm:deleted', { messageId: dm.id });
      io?.to(`user:${dm.recipientId}`).emit('dm:deleted', { messageId: dm.id });
    }
    return { channelMessages: deleted.length, directMessages: dms.length };
  }

  /** Deletes an uploaded file from disk, given its public URL /uploads/<name>. */
  static async removeUploadedFile(url: string | null | undefined) {
    if (!url) return;
    const match = /^\/uploads\/([A-Za-z0-9._-]+)$/.exec(url.split('?')[0] ?? '');
    if (!match?.[1]) return;
    try {
      await fs.promises.unlink(path.join(uploadsDir, match[1]));
    } catch {
      // File already gone: nothing to do
    }
  }

  /**
   * Deletion requested by the user: password and typing the confirmation word are required
   * (the interface asks for DELETE in English, SUPPRIMER in French).
   */
  static async deleteOwnAccount(userId: string, currentPassword: string, confirmation: string) {
    if (!['DELETE', 'SUPPRIMER'].includes((confirmation || '').trim())) {
      throw new UserError('Veuillez saisir SUPPRIMER pour confirmer la suppression du compte.');
    }

    const user = await db.query.users.findFirst({ where: eq(users.id, userId) });
    if (!user || user.deletedAt) {
      throw new UserError('Utilisateur introuvable.');
    }

    const isPasswordValid = await AuthService.verifyPassword(
      user.passwordHash,
      currentPassword || '',
    );
    if (!isPasswordValid) {
      throw new UserError('Le mot de passe actuel est incorrect.');
    }

    return this.deleteAccount(userId);
  }

  /**
   * Erases the account: the `users` row is kept but emptied of all personal data, so that
   * channel messages stay readable under "UTILISATEUR SUPPRIMÉ". Everything else is deleted:
   * DMs (both directions), uploaded files, avatar, friendships, invitations, memberships, sessions.
   * Owned servers go to the oldest member; a server with no other member is deleted.
   */
  static async deleteAccount(userId: string) {
    const filesToRemove: Array<string | null> = [];
    // Before the deletion: afterwards, friendships, DMs and memberships no longer exist
    const contactIds = (await getContactIds(userId).catch(() => [] as string[])).filter(
      (id) => id !== userId,
    );

    const result = await db.transaction(async (tx) => {
      const user = await tx.query.users.findFirst({ where: eq(users.id, userId) });
      if (!user || user.deletedAt) {
        throw new UserError('Utilisateur introuvable.');
      }
      filesToRemove.push(user.avatarUrl);

      // Servers the user is a member of, and the remaining members of each (to notify them)
      const memberships = await tx
        .select({ serverId: serverMembers.serverId })
        .from(serverMembers)
        .where(eq(serverMembers.userId, userId));
      const serverIds = memberships.map((m) => m.serverId);
      const otherMembers = serverIds.length
        ? await tx
            .select({
              id: serverMembers.id,
              serverId: serverMembers.serverId,
              userId: serverMembers.userId,
              joinedAt: serverMembers.joinedAt,
            })
            .from(serverMembers)
            .where(
              and(inArray(serverMembers.serverId, serverIds), ne(serverMembers.userId, userId)),
            )
            .orderBy(asc(serverMembers.joinedAt))
        : [];

      // Owned servers: transferred to the oldest member, otherwise deleted
      const owned = await tx.select().from(servers).where(eq(servers.ownerId, userId));
      const transferred: Array<{ serverId: string; serverName: string; newOwnerId: string }> = [];
      const deletedServerIds: string[] = [];
      for (const server of owned) {
        const heir = otherMembers.find((m) => m.serverId === server.id);
        if (heir) {
          await tx
            .update(servers)
            .set({ ownerId: heir.userId, updatedAt: new Date() })
            .where(eq(servers.id, server.id));
          await tx
            .update(serverMembers)
            .set({ role: 'OWNER' })
            .where(eq(serverMembers.id, heir.id));
          transferred.push({
            serverId: server.id,
            serverName: server.name,
            newOwnerId: heir.userId,
          });
        } else {
          // The server's files (icon, attachments in its channels) before the cascade delete
          filesToRemove.push(server.iconUrl);
          const serverFiles = await tx
            .select({ url: messageAttachments.url })
            .from(messageAttachments)
            .innerJoin(messages, eq(messageAttachments.messageId, messages.id))
            .innerJoin(channels, eq(messages.channelId, channels.id))
            .where(eq(channels.serverId, server.id));
          filesToRemove.push(...serverFiles.map((f) => f.url));
          await tx.delete(servers).where(eq(servers.id, server.id));
          deletedServerIds.push(server.id);
        }
      }

      // Leave every server
      await tx.delete(serverMembers).where(eq(serverMembers.userId, userId));

      // Files attached to channel messages: deleted (the message text stays, anonymized)
      const ownAttachments = await tx
        .select({ id: messageAttachments.id, url: messageAttachments.url })
        .from(messageAttachments)
        .innerJoin(messages, eq(messageAttachments.messageId, messages.id))
        .where(eq(messages.authorId, userId));
      if (ownAttachments.length) {
        filesToRemove.push(...ownAttachments.map((a) => a.url));
        await tx.delete(messageAttachments).where(
          inArray(
            messageAttachments.id,
            ownAttachments.map((a) => a.id),
          ),
        );
      }

      // Private messages in both directions, with their files
      const dmCondition = or(
        eq(directMessages.senderId, userId),
        eq(directMessages.recipientId, userId),
      );
      const dmFiles = await tx
        .select({ attachments: directMessages.attachments })
        .from(directMessages)
        .where(dmCondition);
      for (const dm of dmFiles) {
        for (const a of Array.isArray(dm.attachments) ? dm.attachments : []) {
          filesToRemove.push(typeof a?.url === 'string' ? a.url : null);
        }
      }
      await tx.delete(directMessages).where(dmCondition);

      // Relationships, invitations and tokens
      await tx
        .delete(friendships)
        .where(or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId)));
      await tx.delete(friendInvites).where(eq(friendInvites.userId, userId));
      await tx
        .delete(userBlocks)
        .where(or(eq(userBlocks.blockerId, userId), eq(userBlocks.blockedId, userId)));
      await tx.delete(serverInvites).where(eq(serverInvites.creatorId, userId));
      await tx.delete(refreshTokens).where(eq(refreshTokens.userId, userId));
      await tx.delete(emailVerificationTokens).where(eq(emailVerificationTokens.userId, userId));
      await tx.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, userId));
      await tx.delete(twoFactorBackupCodes).where(eq(twoFactorBackupCodes.userId, userId));
      await tx.delete(schema.arenaBots).where(eq(schema.arenaBots.userId, userId));
      await tx
        .delete(schema.arenaDailyWins)
        .where(
          or(
            eq(schema.arenaDailyWins.winnerId, userId),
            eq(schema.arenaDailyWins.opponentId, userId),
          ),
        );
      await tx.delete(schema.channelVisits).where(eq(schema.channelVisits.userId, userId));
      await tx.delete(schema.userSteamGames).where(eq(schema.userSteamGames.userId, userId));
      await tx.delete(schema.steamAccounts).where(eq(schema.steamAccounts.userId, userId));
      // The account row is kept (anonymized): the cascade delete does not apply here
      await tx.delete(schema.feedback).where(eq(schema.feedback.userId, userId));

      // Anonymize the account: no more email, usable password or profile
      await tx
        .update(users)
        .set({
          username: DELETED_USER_NAME,
          discriminator: '0000',
          email: `deleted-${userId}@deleted.invalid`,
          passwordHash: `!deleted!${crypto.randomBytes(32).toString('hex')}`,
          avatarUrl: null,
          cosmetics: null,
          emailVerified: false,
          isAdmin: false,
          stealthKeyEncrypted: null,
          stealthKeyHash: null,
          twoFactorSecretEncrypted: null,
          twoFactorPendingSecretEncrypted: null,
          twoFactorEnabledAt: null,
          twoFactorLastStep: null,
          knownDevices: [],
          deletedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId));

      return {
        oldEmail: user.email,
        oldUsername: user.username,
        serverIds,
        otherMembers,
        transferred,
        deletedServerIds,
      };
    });

    // After the transaction commits: files, realtime notifications, email
    await Promise.all([...new Set(filesToRemove)].map((url) => this.removeUploadedFile(url)));

    try {
      const io = getIO();
      if (io) {
        // Remaining members see the departure (and the new owner, if any)
        for (const serverId of result.serverIds) {
          if (result.deletedServerIds.includes(serverId)) continue;
          const transfer = result.transferred.find((t) => t.serverId === serverId);
          const recipients = new Set(
            result.otherMembers.filter((m) => m.serverId === serverId).map((m) => m.userId),
          );
          for (const memberId of recipients) {
            io.to(`user:${memberId}`).emit('server:member_left', {
              serverId,
              userId,
              username: result.oldUsername,
              ...(transfer
                ? { newOwnerId: transfer.newOwnerId, serverName: transfer.serverName }
                : {}),
            });
          }
        }

        // Their contacts replace the profile (anonymized messages) and remove the contact
        await emitToContacts(
          userId,
          'user:updated',
          { id: userId, username: DELETED_USER_NAME, discriminator: '0000', avatarUrl: null },
          contactIds,
        );
        await emitToContacts(userId, 'user:cosmetics', { userId, cosmetics: null }, contactIds);
        await emitToContacts(
          userId,
          'user:deleted',
          { userId, username: result.oldUsername },
          contactIds,
        );

        // Realtime sessions of the deleted account: cut off
        io.in(`user:${userId}`).disconnectSockets(true);
      }
    } catch (broadcastErr) {
      console.warn('Erreur lors de la diffusion de la suppression de compte :', broadcastErr);
    }

    try {
      await MailService.sendAccountDeletedNotification(result.oldEmail, result.oldUsername);
    } catch (mailErr) {
      console.error(
        "❌ Erreur lors de l'envoi de la confirmation de suppression de compte :",
        mailErr,
      );
    }

    return {
      success: true,
      transferredServers: result.transferred.length,
      deletedServers: result.deletedServerIds.length,
    };
  }
}

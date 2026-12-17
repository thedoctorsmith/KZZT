/**
 * Test data for LOCAL DEVELOPMENT only.
 *
 *   pnpm dev:seed            creates (or refreshes) 3 verified test accounts, friends with each other and with
 *                            the admins, members of a "DEV // BAC À SABLE" server owned by the first admin
 *   pnpm dev:seed --reset    first erases EVERYTHING except the admin accounts (servers, messages,
 *                            DMs, friendships, reports, uploaded files…), then recreates the test data
 *
 * Refuses to run in production or on a database that is not local.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { and, eq, inArray, or } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  users,
  servers,
  serverMembers,
  channels,
  messages,
  friendships,
  friendInvites,
  directMessages,
  userBlocks,
  serverBans,
  reports,
} from '../db/schema.js';
import { LEGAL_VERSION } from '@kzzt/shared';
import { env } from '../config/env.js';
import { AuthService } from '../services/auth.service.js';
import { ServerService } from '../services/server.service.js';

// Test accounts (used by the "CONNEXION RAPIDE" buttons on the sign-in screen in development)
export const DEV_PASSWORD = 'Kzzt-dev-2026!';
export const DEV_ACCOUNTS = [
  { username: 'ALICE', email: 'alice@dev.test', discriminator: '1001' },
  { username: 'BOB', email: 'bob@dev.test', discriminator: '1002' },
  { username: 'CHARLIE', email: 'charlie@dev.test', discriminator: '1003' },
];
const DEV_SERVER_NAME = 'DEV // BAC À SABLE';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadsDir = path.resolve(__dirname, '../../uploads');

function assertLocalDevelopment() {
  if (env.NODE_ENV === 'production') {
    throw new Error('dev-seed est interdit en production.');
  }
  const host = new URL(env.DATABASE_URL).hostname;
  if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
    throw new Error(`dev-seed refuse une base non locale (hôte : ${host}).`);
  }
}

/** Erases everything except the admin accounts (and their avatar). */
async function resetDatabase() {
  const admins = await db
    .select({ id: users.id, avatarUrl: users.avatarUrl })
    .from(users)
    .where(eq(users.isAdmin, true));
  if (admins.length === 0) {
    throw new Error(
      'Aucun compte administrateur : rien à conserver, réinitialisation annulée par sécurité.',
    );
  }
  const adminIds = admins.map((a) => a.id);

  await db.transaction(async (tx) => {
    await tx.delete(reports);
    await tx.delete(userBlocks);
    await tx.delete(serverBans);
    await tx.delete(directMessages);
    await tx.delete(friendInvites);
    await tx.delete(friendships);
    await tx.delete(servers); // channels, members, messages, attachments and invitations follow by cascade
    const others = await tx.select({ id: users.id }).from(users);
    const toDelete = others.map((u) => u.id).filter((id) => !adminIds.includes(id));
    if (toDelete.length) await tx.delete(users).where(inArray(users.id, toDelete));
    console.log(
      `🧹 Base nettoyée : ${toDelete.length} compte(s) supprimé(s), ${adminIds.length} admin(s) conservé(s).`,
    );
  });

  // Uploaded files: only the admins' avatars are kept
  const keep = new Set(admins.map((a) => a.avatarUrl?.replace(/^\/uploads\//, '')).filter(Boolean));
  if (fs.existsSync(uploadsDir)) {
    let removed = 0;
    for (const file of fs.readdirSync(uploadsDir)) {
      // Hidden files (the folder's .gitignore) and the admins' avatars are kept
      if (!file.startsWith('.') && !keep.has(file)) {
        fs.rmSync(path.join(uploadsDir, file), { force: true });
        removed++;
      }
    }
    console.log(`🧹 ${removed} fichier(s) envoyé(s) supprimé(s).`);
  }
}

async function upsertDevAccount(account: (typeof DEV_ACCOUNTS)[number], passwordHash: string) {
  const existing = await db.query.users.findFirst({ where: eq(users.email, account.email) });
  if (existing) {
    await db
      .update(users)
      .set({
        username: account.username,
        passwordHash,
        emailVerified: true,
        deletedAt: null,
        legalAcceptedVersion: LEGAL_VERSION,
        legalAcceptedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(users.id, existing.id));
    return existing.id;
  }
  const [created] = await db
    .insert(users)
    .values({
      ...account,
      passwordHash,
      emailVerified: true,
      legalAcceptedVersion: LEGAL_VERSION,
      legalAcceptedAt: new Date(),
    })
    .returning({ id: users.id });
  return created!.id;
}

async function ensureFriendship(a: string, b: string) {
  const existing = await db.query.friendships.findFirst({
    where: or(
      and(eq(friendships.requesterId, a), eq(friendships.addresseeId, b)),
      and(eq(friendships.requesterId, b), eq(friendships.addresseeId, a)),
    ),
  });
  if (existing) {
    if (existing.status !== 'ACCEPTED') {
      await db
        .update(friendships)
        .set({ status: 'ACCEPTED', updatedAt: new Date() })
        .where(eq(friendships.id, existing.id));
    }
    return;
  }
  await db.insert(friendships).values({ requesterId: a, addresseeId: b, status: 'ACCEPTED' });
}

async function main() {
  assertLocalDevelopment();
  if (process.argv.includes('--reset')) await resetDatabase();

  const passwordHash = await AuthService.hashPassword(DEV_PASSWORD);
  const devIds: string[] = [];
  for (const account of DEV_ACCOUNTS) devIds.push(await upsertDevAccount(account, passwordHash));

  const admins = await db
    .select({ id: users.id, username: users.username })
    .from(users)
    .where(eq(users.isAdmin, true))
    .orderBy(users.createdAt);
  const owner = admins[0];

  // Friendships: the test accounts with each other and with every admin
  const everyone = [...devIds, ...admins.map((a) => a.id)];
  for (let i = 0; i < everyone.length; i++) {
    for (let j = i + 1; j < everyone.length; j++) {
      const a = everyone[i]!;
      const b = everyone[j]!;
      if (devIds.includes(a) || devIds.includes(b)) await ensureFriendship(a, b);
    }
  }

  // Shared server, owned by the first admin (otherwise by ALICE)
  const ownerId = owner?.id ?? devIds[0]!;
  let server = await db.query.servers.findFirst({ where: eq(servers.name, DEV_SERVER_NAME) });
  if (!server) {
    const created = await ServerService.createServer(ownerId, {
      name: DEV_SERVER_NAME,
      description: 'Serveur de test local',
    });
    server = await db.query.servers.findFirst({ where: eq(servers.id, created.id) });
  }
  for (const userId of everyone) {
    const member = await db.query.serverMembers.findFirst({
      where: and(eq(serverMembers.serverId, server!.id), eq(serverMembers.userId, userId)),
    });
    if (!member)
      await db.insert(serverMembers).values({ serverId: server!.id, userId, role: 'MEMBER' });
  }

  // A few messages so the channel is not empty
  const general = await db.query.channels.findFirst({
    where: and(eq(channels.serverId, server!.id), eq(channels.type, 'TEXT')),
  });
  if (general) {
    const existingMessages = await db
      .select({ id: messages.id })
      .from(messages)
      .where(eq(messages.channelId, general.id))
      .limit(1);
    if (existingMessages.length === 0) {
      await db.insert(messages).values([
        {
          channelId: general.id,
          authorId: devIds[0]!,
          content: 'Salut le bac à sable ! Ici ALICE.',
        },
        {
          channelId: general.id,
          authorId: devIds[1]!,
          content: 'BOB en ligne, prêt pour les tests.',
        },
        { channelId: general.id, authorId: devIds[2]!, content: 'CHARLIE présent 👋' },
      ]);
    }
  }

  console.log('\n✅ Données de test prêtes');
  console.log(`   Serveur : ${DEV_SERVER_NAME} (propriétaire : ${owner?.username ?? 'ALICE'})`);
  console.log(`   Comptes : ${DEV_ACCOUNTS.map((a) => `${a.username} <${a.email}>`).join(', ')}`);
  console.log(`   Mot de passe commun : ${DEV_PASSWORD}`);
  console.log(
    '   Connexion rapide : boutons sur l’écran de connexion de l’app en développement.\n',
  );
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(`❌ ${err.message}`);
    process.exit(1);
  });

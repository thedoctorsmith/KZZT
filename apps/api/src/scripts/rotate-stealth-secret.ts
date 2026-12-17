/**
 * STEALTH_KEY_SECRET rotation: re-encrypts users' stealth keys with a new secret.
 *
 * The keys are never displayed: the script only shows counters.
 *
 * 1. Dry run (no writes), then apply, with the old and new secrets as environment
 *    variables (never as command-line arguments):
 *      docker exec -e STEALTH_KEY_SECRET_OLD=… -e STEALTH_KEY_SECRET_NEW=… kzzt_api_prod \
 *        node apps/api/dist/scripts/rotate-stealth-secret.js            # dry run
 *      … rotate-stealth-secret.js --apply                                # writes, in one transaction
 * 2. Put the new secret in STEALTH_KEY_SECRET in .env, then recreate the API container.
 * 3. Check with the secret in use:
 *      docker exec kzzt_api_prod node apps/api/dist/scripts/rotate-stealth-secret.js --check
 */
import { and, eq, isNotNull } from 'drizzle-orm';
import { db, schema } from '../db/index.js';
import { env } from '../config/env.js';
import {
  decryptStealthKeyWithSecret,
  encryptStealthKeyWithSecret,
} from '../services/auth.service.js';

const apply = process.argv.includes('--apply');
const checkOnly = process.argv.includes('--check');

function tryDecrypt(payload: string, secret: string): string | null {
  try {
    return decryptStealthKeyWithSecret(payload, secret);
  } catch {
    return null;
  }
}

async function main(): Promise<number> {
  const rows = await db
    .select({ id: schema.users.id, encrypted: schema.users.stealthKeyEncrypted })
    .from(schema.users)
    .where(isNotNull(schema.users.stealthKeyEncrypted));

  if (checkOnly) {
    const current = env.STEALTH_KEY_SECRET || env.JWT_ACCESS_SECRET;
    const unreadable = rows.filter((r) => tryDecrypt(r.encrypted!, current) === null).length;
    console.log(
      `Vérification avec le secret en service : ${rows.length - unreadable}/${rows.length} clé(s) lisible(s).`,
    );
    return unreadable === 0 ? 0 : 1;
  }

  const oldSecret = process.env.STEALTH_KEY_SECRET_OLD ?? '';
  const newSecret = process.env.STEALTH_KEY_SECRET_NEW ?? '';
  if (!oldSecret || !newSecret) {
    console.error(
      '✖ STEALTH_KEY_SECRET_OLD et STEALTH_KEY_SECRET_NEW sont requis (variables d’environnement).',
    );
    return 1;
  }
  if (newSecret.length < 32) {
    console.error(
      '✖ Le nouveau secret doit comporter au moins 32 caractères (openssl rand -hex 32).',
    );
    return 1;
  }
  if (newSecret === oldSecret) {
    console.error('✖ Le nouveau secret est identique à l’ancien.');
    return 1;
  }

  const updates: { id: string; from: string; to: string }[] = [];
  let alreadyRotated = 0;
  let unreadable = 0;
  for (const row of rows) {
    const payload = row.encrypted!;
    const plain = tryDecrypt(payload, oldSecret);
    if (plain === null) {
      if (tryDecrypt(payload, newSecret) !== null) alreadyRotated++;
      else unreadable++;
      continue;
    }
    const reencrypted = encryptStealthKeyWithSecret(plain, newSecret);
    if (tryDecrypt(reencrypted, newSecret) !== plain) {
      console.error('✖ Contrôle du rechiffrement échoué : arrêt sans aucune écriture.');
      return 1;
    }
    updates.push({ id: row.id, from: payload, to: reencrypted });
  }

  console.log(
    `${rows.length} clé(s) furtive(s) : ${updates.length} à rechiffrer, ${alreadyRotated} déjà avec le nouveau secret, ${unreadable} illisible(s) avec les deux secrets.`,
  );
  if (unreadable > 0) {
    console.error(
      '✖ Des clés ne se déchiffrent avec aucun des deux secrets : vérifiez l’ancien secret. Rien n’a été écrit.',
    );
    return 1;
  }
  if (!apply) {
    console.log('Simulation : rien n’a été écrit. Relancez avec --apply pour rechiffrer.');
    return 0;
  }

  await db.transaction(async (tx) => {
    for (const u of updates) {
      const res = await tx
        .update(schema.users)
        .set({ stealthKeyEncrypted: u.to })
        .where(and(eq(schema.users.id, u.id), eq(schema.users.stealthKeyEncrypted, u.from)))
        .returning({ id: schema.users.id });
      if (res.length !== 1)
        throw new Error('Une clé a changé pendant la rotation : transaction annulée.');
    }
  });
  console.log(
    `✔ ${updates.length} clé(s) rechiffrée(s). Mettez maintenant le nouveau secret dans STEALTH_KEY_SECRET et recréez l’API.`,
  );
  return 0;
}

main()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error('✖', err instanceof Error ? err.message : err);
    process.exit(1);
  });

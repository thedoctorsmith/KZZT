/**
 * Repairs missing friendships left over from when DMs were open to everyone.
 *
 * A pair of users counts as a real relationship if each has already sent
 * at least one private message to the other. For those pairs:
 *   - no friendship in the database → an ACCEPTED friendship is created
 *   - PENDING request                → switched to ACCEPTED
 *   - BLOCKED / ACCEPTED             → unchanged
 * One-way conversations are never converted (so spam is not turned into a friendship).
 *
 * Dry run (no writes):
 *   docker exec kzzt_api_prod node apps/api/dist/scripts/repair-dm-friendships.js
 * Apply:
 *   docker exec kzzt_api_prod node apps/api/dist/scripts/repair-dm-friendships.js --apply
 * The script is idempotent: running it again after applying changes nothing.
 */
import { sql } from 'drizzle-orm';
import { db } from '../db/index.js';

const apply = process.argv.includes('--apply');

interface PairRow extends Record<string, unknown> {
  user_a: string;
  user_b: string;
  username_a: string;
  username_b: string;
  mutual: boolean;
  friendship_id: string | null;
  friendship_status: string | null;
}

const rows = (await db.execute(sql`
  WITH pairs AS (
    SELECT
      LEAST(sender_id, recipient_id) AS user_a,
      GREATEST(sender_id, recipient_id) AS user_b,
      COUNT(DISTINCT sender_id) = 2 AS mutual
    FROM direct_messages
    WHERE sender_id <> recipient_id
    GROUP BY 1, 2
  )
  SELECT
    p.user_a, p.user_b, p.mutual,
    ua.username AS username_a, ub.username AS username_b,
    f.id AS friendship_id, f.status::text AS friendship_status
  FROM pairs p
  JOIN users ua ON ua.id = p.user_a
  JOIN users ub ON ub.id = p.user_b
  LEFT JOIN friendships f
    ON (f.requester_id = p.user_a AND f.addressee_id = p.user_b)
    OR (f.requester_id = p.user_b AND f.addressee_id = p.user_a)
  WHERE f.id IS NULL OR f.status = 'PENDING'
  ORDER BY ua.username, ub.username
`)) as unknown as PairRow[];

const toRepair = rows.filter((r) => r.mutual);
const oneWay = rows.filter((r) => !r.mutual);

console.log(
  apply
    ? '🔧 RÉPARATION DES AMITIÉS (application)'
    : '🔍 RÉPARATION DES AMITIÉS (simulation, rien n’est modifié)',
);
console.log('');

if (toRepair.length === 0) {
  console.log('✔ Aucune amitié à réparer.');
} else {
  console.log(`Conversations dans les deux sens sans amitié acceptée : ${toRepair.length}`);
  for (const r of toRepair) {
    const action =
      r.friendship_status === 'PENDING' ? 'demande en attente → acceptée' : 'amitié créée';
    console.log(`  • ${r.username_a} ↔ ${r.username_b} : ${action}`);
  }
}

if (oneWay.length > 0) {
  console.log('');
  console.log(
    `Conversations à sens unique laissées telles quelles (une demande d'ami reste nécessaire) : ${oneWay.length}`,
  );
  for (const r of oneWay) {
    console.log(`  • ${r.username_a} ↔ ${r.username_b}`);
  }
}

if (apply && toRepair.length > 0) {
  await db.transaction(async (tx) => {
    for (const r of toRepair) {
      if (r.friendship_id) {
        await tx.execute(sql`
          UPDATE friendships SET status = 'ACCEPTED', updated_at = NOW()
          WHERE id = ${r.friendship_id} AND status = 'PENDING'
        `);
      } else {
        await tx.execute(sql`
          INSERT INTO friendships (requester_id, addressee_id, status)
          VALUES (${r.user_a}, ${r.user_b}, 'ACCEPTED')
        `);
      }
    }
  });
  console.log('');
  console.log(
    `✔ ${toRepair.length} amitié(s) réparée(s). Les utilisateurs concernés les verront au prochain rafraîchissement.`,
  );
} else if (!apply && toRepair.length > 0) {
  console.log('');
  console.log('→ Relancez avec --apply pour appliquer ces corrections.');
}

process.exit(0);

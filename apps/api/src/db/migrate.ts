import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { env } from '../config/env.js';
import { fileURLToPath } from 'url';

async function runMigrations() {
  console.log('⏳ Exécution des migrations Drizzle vers PostgreSQL...');
  const migrationClient = postgres(env.DATABASE_URL, { max: 1 });
  const migrationDb = drizzle(migrationClient);

  try {
    await migrate(migrationDb, {
      migrationsFolder: fileURLToPath(new URL('../../drizzle', import.meta.url)),
    });
    console.log('✅ Migrations appliquées avec succès !');
  } catch (error) {
    console.error('❌ Échec des migrations :', error);
    process.exit(1);
  } finally {
    await migrationClient.end();
  }
}

runMigrations();

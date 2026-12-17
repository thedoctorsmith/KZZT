import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema.js';
import { env } from '../config/env.js';

// postgres client configuration with a connection pool
const queryClient = postgres(env.DATABASE_URL, {
  max: 10,
  idle_timeout: 20,
  connect_timeout: 10,
  // The startup schema checks (IF NOT EXISTS) print one harmless notice per existing column
  onnotice: () => {},
});

export const db = drizzle(queryClient, { schema });
export { schema };

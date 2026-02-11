import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { env } from "../common/env.js";
import { logger } from "../common/logger.js";

const { Pool } = pg;

export const pool = new Pool({
  connectionString: env.DATABASE_URL,
});

export const db = drizzle(pool);

// /// Run migrations on boot (so a fresh docker volume has tables)
export async function runMigrations() {
  // /// IMPORTANT: use the same path your migrations folder lives in
  // If your folder is different, adjust this string.
  await migrate(db, { migrationsFolder: "drizzle" });
  logger.info("DB migrations applied");
}

export async function assertDbConnection() {
  // /// ensure DB reachable
  await pool.query("select 1");
  logger.info("DB connected");

  // /// ensure tables exist
  await runMigrations();
}

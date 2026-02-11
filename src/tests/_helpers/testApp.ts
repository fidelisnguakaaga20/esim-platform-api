import type { FastifyInstance } from "fastify";
import Fastify from "fastify";
import path from "node:path";

import { jwtPlugin } from "../../common/jwt.js";
import { authRoutes } from "../../modules/auth/routes.js";
import { meRoutes } from "../../modules/me/routes.js";
import { planRoutes } from "../../modules/plans/routes.js";
import { orderRoutes } from "../../modules/orders/routes.js";
import { webhookRoutes } from "../../modules/webhooks/routes.js";

import { db } from "../../db/client.js";
import { migrate } from "drizzle-orm/node-postgres/migrator";

let didMigrate = false;

async function runMigrationsOnce() {
  if (didMigrate) return;
  didMigrate = true;

  // ✅ Drizzle migrator tracks applied migrations; safe to call repeatedly
  await migrate(db as any, { migrationsFolder: path.resolve("drizzle") });
}

export async function buildTestApp(): Promise<FastifyInstance> {
  await runMigrationsOnce();

  const app = Fastify({ logger: false });

  app.get("/health", async () => ({ ok: true }));

  await app.register(jwtPlugin);
  await app.register(authRoutes);
  await app.register(meRoutes);
  await app.register(planRoutes);
  await app.register(orderRoutes);
  await app.register(webhookRoutes);

  await app.ready();
  return app;
}

// ✅ Guard so afterAll doesn't crash if app failed to build
export async function closeTestApp(app?: FastifyInstance) {
  if (!app) return;
  await app.close();
}

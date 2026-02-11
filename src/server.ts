import Fastify, { FastifyInstance } from "fastify";
import { env } from "./common/env.js";
import { assertDbConnection } from "./db/client.js";

import { jwtPlugin } from "./common/jwt.js";
import { authRoutes } from "./modules/auth/routes.js";
import { planRoutes } from "./modules/plans/routes.js";
import { meRoutes } from "./modules/me/routes.js";
import { orderRoutes } from "./modules/orders/routes.js";
import { webhookRoutes } from "./modules/webhooks/routes.js";

export function buildApp(): FastifyInstance {
  const app = Fastify({
    logger: {
      level: env.LOG_LEVEL,
      transport:
        env.NODE_ENV === "development"
          ? { target: "pino-pretty", options: { colorize: true } }
          : undefined,
    },
  });

  app.get("/health", async () => ({ ok: true }));

  app.register(jwtPlugin);
  app.register(authRoutes);
  app.register(meRoutes);
  app.register(planRoutes);
  app.register(orderRoutes);
  app.register(webhookRoutes);

  return app;
}

async function main() {
  await assertDbConnection();
  const app = buildApp();

  await app.listen({ port: env.PORT, host: "0.0.0.0" });
  app.log.info(`Server running on :${env.PORT}`);
}

if (process.env.NODE_ENV !== "test") {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

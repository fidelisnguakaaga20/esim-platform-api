import Fastify, { FastifyInstance } from "fastify";
import { ZodError } from "zod";
import { env } from "./common/env.js";
import { jwtPlugin } from "./common/jwt.js";

import { authRoutes } from "./modules/auth/routes.js";
import { meRoutes } from "./modules/me/routes.js";
import { planRoutes } from "./modules/plans/routes.js";
import { orderRoutes } from "./modules/orders/routes.js";
import { webhookRoutes } from "./modules/webhooks/routes.js";
import { startWorkerIfNeeded } from "./worker.js";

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

  // ✅ Return 400 for Zod validation errors (not 500)
  app.setErrorHandler((err, req, reply) => {
    if (err instanceof ZodError) {
      return reply.code(400).send({
        message: "Validation error",
        issues: err.issues,
      });
    }

    const status = (err as any)?.statusCode ?? 500;

    return reply.code(status).send({
      message: status >= 500 ? "Internal Server Error" : err.message,
    });
  });

  // Plugins FIRST
  app.register(jwtPlugin);

  // Routes
  app.register(authRoutes);
  app.register(meRoutes);
  app.register(planRoutes);
  app.register(orderRoutes);

  // Webhooks (no JWT; shared secret header)
  app.register(webhookRoutes);

  // ✅ Start async provisioning worker (non-test environments only)
  if (env.NODE_ENV !== "test") {
    startWorkerIfNeeded();
  }

  return app;
}

import fp from "fastify-plugin";
import fastifyJwt from "@fastify/jwt";
import type { FastifyPluginAsync } from "fastify";
import { env } from "./env.js";

declare module "fastify" {
  interface FastifyInstance {
    authenticate: (request: any, reply: any) => Promise<void>;
  }
}

const jwtPluginImpl: FastifyPluginAsync = async (app) => {
  // ✅ IMPORTANT:
  // This plugin must NOT globally enforce auth (no onRequest hook),
  // otherwise /auth/signup, /auth/login and public endpoints will start returning 401 in tests.

  await app.register(fastifyJwt, {
    secret: env.JWT_SECRET,
    sign: {
      expiresIn: env.JWT_EXPIRES_IN,
    },
  });

  // Route-level guard: use as preHandler only where needed
  app.decorate("authenticate", async (request: any, reply: any) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.code(401).send({ error: "Unauthorized" });
    }
  });
};

export const jwtPlugin = fp(jwtPluginImpl, { name: "jwtPlugin" });

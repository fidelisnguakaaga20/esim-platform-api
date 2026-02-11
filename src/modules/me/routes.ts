import { FastifyInstance } from "fastify";
import { authGuard } from "../../common/guards.js";
import { db } from "../../db/client.js";
import { users } from "../../db/schema.js";
import { eq } from "drizzle-orm";

export async function meRoutes(app: FastifyInstance) {
  app.get("/me", { preHandler: [authGuard] }, async (req, reply) => {
    const jwtUser = req.user as { sub?: string; role?: string } | undefined;
    const userId = jwtUser?.sub;

    if (!userId) return reply.code(401).send({ message: "Unauthorized" });

    const [u] = await db.select().from(users).where(eq(users.id, userId));
    if (!u) return reply.code(401).send({ message: "Unauthorized" });

    return reply.send({
      id: u.id,
      email: u.email,
      role: u.role,
      created_at: u.created_at,
      updated_at: u.updated_at,
    });
  });
}

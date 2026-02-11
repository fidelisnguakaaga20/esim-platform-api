import { FastifyInstance } from "fastify";
import { authGuard } from "../../common/guards.js";
import { db } from "../../db/client.js";
import { users } from "../../db/schema.js";
import { eq } from "drizzle-orm";

export async function meRoute(app: FastifyInstance) {
  app.get("/me", { preHandler: authGuard }, async (req) => {
    const userId = (req.user as any).sub;
    const [user] = await db
      .select({ id: users.id, email: users.email, role: users.role })
      .from(users)
      .where(eq(users.id, userId));
    return user;
  });
}

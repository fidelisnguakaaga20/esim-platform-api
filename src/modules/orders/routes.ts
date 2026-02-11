import { FastifyInstance } from "fastify";
import { z } from "zod";
import { db } from "../../db/client.js";
import { orders, plans, esims } from "../../db/schema.js"; // ///// added esims
import { and, eq } from "drizzle-orm";
import { authGuard } from "../../common/guards.js";
import { enqueueProvisioning } from "../../queue/provisioningQueue.js";
import { provisionOrder } from "../../worker.js";
import { env } from "../../common/env.js";
import { decryptActivationCode } from "../../common/crypto.js"; // ///// added

const createOrderBodySchema = z
  .object({
    // Canonical snake_case
    plan_id: z.string().uuid().optional(),

    // Back-compat
    planId: z.string().uuid().optional(),
  })
  .strict()
  .refine((v) => v.plan_id || v.planId, {
    message: "plan_id or planId is required",
    path: ["plan_id"],
  });

const idParamsSchema = z.object({
  id: z.string().uuid(),
});

function getUserFromReq(req: any) {
  const u = req.user as { sub?: string; role?: string } | undefined;
  return { userId: u?.sub, role: u?.role };
}

export async function orderRoutes(app: FastifyInstance) {
  // CREATE ORDER (idempotent via Idempotency-Key header)
  app.post("/orders", { preHandler: [authGuard] }, async (req, reply) => {
    const { userId } = getUserFromReq(req);
    if (!userId) return reply.code(401).send({ message: "Unauthorized" });

    const idemKey = req.headers["idempotency-key"];
    if (!idemKey || typeof idemKey !== "string") {
      return reply.code(400).send({ message: "Idempotency-Key required" });
    }

    const body = createOrderBodySchema.parse(req.body);
    const planId = body.plan_id ?? body.planId!;

    const [plan] = await db
      .select()
      .from(plans)
      .where(and(eq(plans.id, planId), eq(plans.is_active, true)));

    if (!plan) return reply.code(404).send({ message: "Plan not found" });

    const [existing] = await db
      .select()
      .from(orders)
      .where(and(eq(orders.user_id, userId), eq(orders.idempotency_key, idemKey)));

    if (existing) return reply.send(existing);

    const [created] = await db
      .insert(orders)
      .values({
        user_id: userId,
        plan_id: plan.id,
        status: "CREATED",
        amount: plan.price,
        currency: plan.currency,
        idempotency_key: idemKey,
      })
      .returning();

    return reply.code(201).send(created);
  });

  // GET ORDER BY ID (owner or ADMIN)
  app.get("/orders/:id", { preHandler: [authGuard] }, async (req, reply) => {
    const { userId, role } = getUserFromReq(req);
    if (!userId) return reply.code(401).send({ message: "Unauthorized" });

    const { id } = idParamsSchema.parse(req.params);

    const [order] = await db.select().from(orders).where(eq(orders.id, id));
    if (!order) return reply.code(404).send({ message: "Order not found" });

    if (order.user_id !== userId && role !== "ADMIN") {
      return reply.code(403).send({ message: "Forbidden" });
    }

    return reply.send(order);
  });

  // ///// NEW: GET eSIM activation details for an order (owner or ADMIN)
  // Buyer requirement: "receive activation details" via API, not only DB.
  app.get("/orders/:id/esim", { preHandler: [authGuard] }, async (req, reply) => {
    const { userId, role } = getUserFromReq(req);
    if (!userId) return reply.code(401).send({ message: "Unauthorized" });

    const { id } = idParamsSchema.parse(req.params);

    const [order] = await db.select().from(orders).where(eq(orders.id, id));
    if (!order) return reply.code(404).send({ message: "Order not found" });

    if (order.user_id !== userId && role !== "ADMIN") {
      return reply.code(403).send({ message: "Forbidden" });
    }

    const [esim] = await db.select().from(esims).where(eq(esims.order_id, id));
    if (!esim) {
      // Not provisioned yet (or failed) — make this explicit
      return reply.code(404).send({ message: "eSIM not provisioned yet" });
    }

    // decrypt only at response time (encrypted at rest in DB)
    let activationCode: string;
    try {
      activationCode = decryptActivationCode(esim.activation_code);
    } catch {
      // Don’t leak crypto errors; treat as server misconfig/corruption
      return reply.code(500).send({ message: "Failed to decrypt activation code" });
    }

    return reply.send({
      order_id: esim.order_id,
      state: esim.state,
      activation_code: activationCode,
      created_at: esim.created_at,
    });
  });

  // PAY ORDER
  app.post("/orders/:id/pay", { preHandler: [authGuard] }, async (req, reply) => {
    const { userId } = getUserFromReq(req);
    if (!userId) return reply.code(401).send({ message: "Unauthorized" });

    const { id } = idParamsSchema.parse(req.params);

    const [order] = await db.select().from(orders).where(eq(orders.id, id));
    if (!order) return reply.code(404).send({ message: "Order not found" });

    if (order.user_id !== userId) {
      return reply.code(403).send({ message: "Forbidden" });
    }

    // Idempotent pay: if already moved forward, just return current state
    if (order.status !== "CREATED") {
      return reply.send(order);
    }

    // ✅ Move into PROVISIONING immediately after pay
    const [updated] = await db
      .update(orders)
      .set({ status: "PROVISIONING", updated_at: new Date() })
      .where(eq(orders.id, id))
      .returning();

    // TEST MODE: bypass Redis for deterministic tests
    if (env.NODE_ENV === "test") {
      await provisionOrder(updated.id);
    } else {
      await enqueueProvisioning(updated.id);
    }

    return reply.send(updated);
  });
}

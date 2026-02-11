import { FastifyInstance } from "fastify";
import { z } from "zod";
import { db } from "../../db/client.js";
import { esims } from "../../db/schema.js";
import { eq } from "drizzle-orm";
import { env } from "../../common/env.js";

type EsimState = "ISSUED" | "INSTALLED" | "ACTIVE" | "SUSPENDED" | "TERMINATED";

// ✅ Allow ISSUED in payload so invalid-transition test reaches lifecycle logic (returns 409)
const webhookBodySchema = z
  .object({
    orderId: z.string().uuid(),
    event: z.enum(["ISSUED", "INSTALLED", "ACTIVE", "SUSPENDED", "TERMINATED"]),
  })
  .strict();

function assertWebhookSecret(req: any) {
  const header =
    req.headers["x-webhook-secret"] ?? req.headers["X-Webhook-Secret"];
  return typeof header === "string" && header === env.WEBHOOK_SECRET;
}

function canTransition(current: EsimState, next: EsimState) {
  const allowed: Record<EsimState, EsimState[]> = {
    ISSUED: ["INSTALLED"],
    INSTALLED: ["ACTIVE"],
    ACTIVE: ["SUSPENDED", "TERMINATED"],
    SUSPENDED: ["ACTIVE", "TERMINATED"],
    TERMINATED: [],
  };

  return allowed[current].includes(next);
}

export async function webhookRoutes(app: FastifyInstance) {
  app.post("/webhooks/esim-events", async (req, reply) => {
    if (!assertWebhookSecret(req)) {
      return reply.code(401).send({ message: "Unauthorized" });
    }

    const parsed = webhookBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({
        message: "Invalid webhook payload",
        errors: parsed.error.format(),
      });
    }

    const { orderId, event } = parsed.data;
    const nextState = event as EsimState;

    const [esim] = await db
      .select()
      .from(esims)
      .where(eq(esims.order_id, orderId));

    if (!esim) {
      return reply.code(404).send({ message: "eSIM not found for order" });
    }

    const currentState = esim.state as EsimState;

    if (!canTransition(currentState, nextState)) {
      return reply.code(409).send({
        message: "Invalid state transition",
        current: currentState,
        attempted: nextState,
      });
    }

    const [updated] = await db
      .update(esims)
      .set({ state: nextState })
      .where(eq(esims.id, esim.id))
      .returning();

    const { activation_code, ...safe } = updated as any;
    return reply.send(safe);
  });
}

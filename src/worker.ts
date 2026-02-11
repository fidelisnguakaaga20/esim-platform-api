import { db } from "./db/client.js";
import { esims, orders } from "./db/schema.js";
import { eq } from "drizzle-orm";
import { mockProvisionEsim } from "./providers/mockEsimProvider.js";
import { encryptActivationCode } from "./common/crypto.js";
import { startProvisioningWorker } from "./queue/provisioningQueue.js";
import { env } from "./common/env.js";
import { logger } from "./common/logger.js";

export async function provisionOrder(orderId: string) {
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId));
  if (!order) throw new Error("Order not found");

  // Idempotent: do nothing if already provisioned
  const [existing] = await db.select().from(esims).where(eq(esims.order_id, orderId));
  if (existing) return;

  const { activationCode } = await mockProvisionEsim(orderId);
  const encrypted = encryptActivationCode(activationCode);

  await db.insert(esims).values({
    order_id: orderId,
    activation_code: encrypted,
    state: "ISSUED",
  });

  await db
    .update(orders)
    .set({ status: "PROVISIONED", updated_at: new Date() })
    .where(eq(orders.id, orderId));
}

export function startWorkerIfNeeded() {
  if (env.NODE_ENV === "test") return;

  startProvisioningWorker(async (orderId) => {
    logger.info({ orderId }, "Worker received provisioning job");
    await provisionOrder(orderId);
  });

  logger.info("Provisioning worker started");
}

/**
 * IMPORTANT:
 * On Windows, the old `import.meta.url === file://${process.argv[1]}` check is unreliable.
 * For `pnpm worker`, we ALWAYS start the worker here.
 */
startWorkerIfNeeded();

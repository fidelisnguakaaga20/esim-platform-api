import { Queue, Worker, type Job } from "bullmq";
import IORedis from "ioredis";
import { env } from "../common/env.js";
import { logger } from "../common/logger.js";

let connection: IORedis | null = null;
let queue: Queue | null = null;
let worker: Worker | null = null;

function getConnection() {
  if (connection) return connection;

  connection = new IORedis(env.REDIS_URL, {
    maxRetriesPerRequest: null,
  });

  return connection;
}

function getQueue() {
  if (queue) return queue;

  queue = new Queue("provisioning", {
    connection: getConnection(),
  });

  return queue;
}

/**
 * Enqueue provisioning job (idempotent)
 * NOTE: BullMQ does NOT allow ":" in jobId.
 */
export async function enqueueProvisioning(orderId: string) {
  await getQueue().add(
    "provision-esim",
    { orderId },
    {
      // Use dash instead of colon (colon causes BullMQ error)
      jobId: `order-${orderId}`, // idempotent key

      // retry config
      attempts: 5,
      backoff: {
        type: "exponential",
        delay: 500,
      },

      removeOnComplete: true,
      removeOnFail: false,
    }
  );
}

export function startProvisioningWorker(handler: (orderId: string) => Promise<void>) {
  if (worker) return worker;

  worker = new Worker(
    "provisioning",
    async (job: Job) => {
      const orderId = job.data?.orderId as string;

      if (!orderId) {
        throw new Error("Missing orderId");
      }

      // ///// Stage 8 proof: log attempt number
      logger.info(
        {
          jobId: job.id,
          orderId,
          attempt: job.attemptsMade + 1,
          maxAttempts: job.opts.attempts,
        },
        "Provisioning job attempt"
      );

      await handler(orderId);
    },
    {
      connection: getConnection(),
    }
  );

  worker.on("completed", (job) => {
    logger.info(
      {
        jobId: job.id,
        attemptsMade: job.attemptsMade,
      },
      "Provisioning job completed"
    );
  });

  worker.on("failed", (job, err) => {
    logger.error(
      {
        jobId: job?.id,
        attemptsMade: job?.attemptsMade,
        err,
      },
      "Provisioning job failed"
    );
  });

  return worker;
}

export async function stopProvisioningWorker() {
  if (worker) await worker.close();
  if (queue) await queue.close();
  if (connection) await connection.quit();

  worker = null;
  queue = null;
  connection = null;
}

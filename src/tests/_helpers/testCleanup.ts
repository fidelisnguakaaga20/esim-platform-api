import { closeDb } from "../../db/client.js";
import { stopProvisioningWorker } from "../../queue/provisioningQueue.js";

let didCleanup = false;

export async function cleanupTestHandles() {
  if (didCleanup) return;
  didCleanup = true;

  await stopProvisioningWorker();
  await closeDb();
}

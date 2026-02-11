import { env } from "../common/env.js";

let failedOnce = false;

export async function mockProvisionEsim(orderId: string) {
  // Stage 8 deterministic retry proof: fail only once per process
  if (env.MOCK_PROVIDER_FAIL_ONCE === "true" && !failedOnce) {
    failedOnce = true;
    throw new Error("Mock provider fail-once (for retry proof)");
  }

  // Optional random failures (only if explicitly enabled)
  if (env.NODE_ENV !== "test" && env.MOCK_PROVIDER_RANDOM_FAIL === "true") {
    const roll = Math.random();
    if (roll < 0.2) throw new Error("Mock provider transient failure");
  }

  return {
    activationCode: `v1:${orderId}:ACTIVATION-CODE`,
  };
}

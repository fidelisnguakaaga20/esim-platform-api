import IORedis from "ioredis";
import { env } from "../common/env.js";

export const redis = new IORedis(env.REDIS_URL, {
  maxRetriesPerRequest: null,
});

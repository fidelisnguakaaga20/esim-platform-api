import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  PORT: z.coerce.number().default(3000),

  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),

  DATABASE_URL: z.string().url(),
  LOG_LEVEL: z.string().default("info"),

  JWT_SECRET: z.string().min(1),
  JWT_EXPIRES_IN: z.string().default("15m"),

  // Stage 5
  REDIS_URL: z.string().min(1),

  // Stage 6
  WEBHOOK_SECRET: z.string().min(1),

  // Stage 7
  ACTIVATION_CODE_ENC_KEY: z.string().min(1),

  // Stage 8 (retry proof)
  MOCK_PROVIDER_FAIL_ONCE: z.enum(["true", "false"]).optional(),
  MOCK_PROVIDER_RANDOM_FAIL: z.enum(["true", "false"]).optional(),
});

export const env = envSchema.parse(process.env);

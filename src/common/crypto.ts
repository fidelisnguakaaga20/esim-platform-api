import crypto from "crypto";
import { env } from "./env.js";

function keyFromEnv(): Buffer {
  const raw = Buffer.from(env.ACTIVATION_CODE_ENC_KEY, "base64");
  if (raw.length !== 32) {
    throw new Error("ACTIVATION_CODE_ENC_KEY must be base64 for 32 bytes");
  }
  return raw;
}

export function encryptActivationCode(plain: string): string {
  const key = keyFromEnv();
  const iv = crypto.randomBytes(12); // GCM standard
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);

  const ciphertext = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  // format: enc:v1:<iv_b64>:<tag_b64>:<ct_b64>
  return [
    "enc",
    "v1",
    iv.toString("base64"),
    tag.toString("base64"),
    ciphertext.toString("base64"),
  ].join(":");
}

export function decryptActivationCode(payload: string): string {
  const parts = payload.split(":");
  if (parts.length !== 5 || parts[0] !== "enc" || parts[1] !== "v1") {
    throw new Error("Invalid encrypted activation code format");
  }

  const [, , ivB64, tagB64, ctB64] = parts;
  const key = keyFromEnv();

  const iv = Buffer.from(ivB64, "base64");
  const tag = Buffer.from(tagB64, "base64");
  const ciphertext = Buffer.from(ctB64, "base64");

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);

  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plain.toString("utf8");
}

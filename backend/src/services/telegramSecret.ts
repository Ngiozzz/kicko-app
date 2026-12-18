import crypto from "node:crypto";

/** Telegram sends this secret with every webhook delivery (set with setWebhook), so only Telegram can match it. */
export function webhookSecretMatches(header: unknown): boolean {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret || typeof header !== "string") return false;
  const a = Buffer.from(header);
  const b = Buffer.from(secret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

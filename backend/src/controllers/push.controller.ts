import type { Request, Response } from "express";
import { supabase } from "../config/supabase.js";
import { sendPush, vapidPublicKey } from "../services/push.service.js";

/** The VAPID public key the browser needs to subscribe. Served here so the web app needs no extra env var. */
export function getPushKey(_req: Request, res: Response) {
  if (!vapidPublicKey) return res.status(503).json({ error: "Push notifications aren't set up yet." });
  res.status(200).json({ publicKey: vapidPublicKey });
}

/** Saves this browser's subscription for the caller. Upserts on endpoint, so a device that switches accounts moves to the new user. */
export async function subscribePush(req: Request, res: Response) {
  const sub = req.body?.subscription;
  const endpoint = typeof sub?.endpoint === "string" ? sub.endpoint : null;
  const p256dh = sub?.keys?.p256dh;
  const auth = sub?.keys?.auth;
  if (!endpoint || !endpoint.startsWith("https://") || typeof p256dh !== "string" || typeof auth !== "string") {
    return res.status(400).json({ error: "Invalid push subscription." });
  }

  const { error } = await supabase.from("push_subscriptions").upsert(
    { user_id: req.user!.id, endpoint, p256dh, auth, user_agent: String(req.headers["user-agent"] ?? "").slice(0, 300) },
    { onConflict: "endpoint" },
  );
  if (error) {
    console.error("subscribePush error:", error);
    return res.status(500).json({ error: "Could not turn on notifications." });
  }
  res.status(204).send();
}

/** Removes this browser's subscription (push turned off, or signing out on a shared device). */
export async function unsubscribePush(req: Request, res: Response) {
  const endpoint = req.body?.endpoint;
  if (typeof endpoint !== "string") return res.status(400).json({ error: "Missing endpoint." });
  await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint).eq("user_id", req.user!.id);
  res.status(204).send();
}

/** "Send a test" in settings — proves the whole chain works on this phone. */
export async function testPush(req: Request, res: Response) {
  const delivered = await sendPush(req.user!.id, {
    title: "Kicko notifications are on",
    body: "This is how we'll remind you before your games.",
    link: "/player",
    tag: "kicko-test",
  });
  res.status(200).json({ delivered });
}

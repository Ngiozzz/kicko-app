import type { Request, Response } from "express";
import { askForPhone, createLink, handleUpdate, linkStatus, telegramConfigured, unlink, webhookSecretMatches } from "../services/telegram.service.js";

/** Settings: is this account connected to the Kicko bot? */
export async function getTelegramStatus(req: Request, res: Response) {
  if (!telegramConfigured) return res.status(200).json({ available: false, connected: false, firstName: null, bot: null });
  const status = await linkStatus(req.user!.id);
  res.status(200).json({ available: true, ...status });
}

/** Settings: "Connect Telegram" — a one-time t.me link that opens the bot. */
export async function createTelegramLink(req: Request, res: Response) {
  if (!telegramConfigured) return res.status(503).json({ error: "Telegram alerts aren't set up yet." });
  try {
    res.status(200).json({ url: await createLink(req.user!.id) });
  } catch (err) {
    console.error("createTelegramLink error:", err);
    res.status(502).json({ error: "Couldn't reach Telegram. Please try again." });
  }
}

/** Settings: "Disconnect". */
export async function deleteTelegramLink(req: Request, res: Response) {
  await unlink(req.user!.id);
  res.status(204).send();
}

/** Telegram → us (production). Always 200 so Telegram doesn't retry a bad update forever. */
export async function telegramWebhook(req: Request, res: Response) {
  if (!webhookSecretMatches(req.headers["x-telegram-bot-api-secret-token"])) return res.status(401).end();
  res.status(200).end();
  handleUpdate(req.body).catch((err) => console.error("telegram webhook error:", err));
}

/** Settings: "Verify with Telegram" — the bot sends a Share my number button. */
export async function requestTelegramPhone(req: Request, res: Response) {
  if (!telegramConfigured) return res.status(503).json({ error: "Telegram isn't set up yet." });
  const sent = await askForPhone(req.user!.id);
  if (!sent) return res.status(409).json({ error: "Connect Telegram first." });
  res.status(200).json({ sent: true });
}

import type { Request, Response } from "express";
import { askForPhone, botConfigured, botForRole, createLink, handleUpdate, linkStatus, unlink, webhookSecretMatches, type BotKey } from "../services/telegram.service.js";

// Settings → Connect Telegram. Players connect to the player bot, owners and
// managers to the venue bot (botForRole); the frontend doesn't need to know which.

/** Settings: is this account connected to its Kicko bot? */
export async function getTelegramStatus(req: Request, res: Response) {
  const bot = botForRole(req.user!.role);
  if (!botConfigured(bot)) return res.status(200).json({ available: false, connected: false, firstName: null, bot: null, kind: bot });
  const status = await linkStatus(req.user!.id, bot);
  res.status(200).json({ available: true, ...status, kind: bot });
}

/** Settings: "Connect Telegram" — a one-time t.me link that opens the bot. */
export async function createTelegramLink(req: Request, res: Response) {
  const bot = botForRole(req.user!.role);
  if (!botConfigured(bot)) return res.status(503).json({ error: "Telegram alerts aren't set up yet." });
  try {
    res.status(200).json({ url: await createLink(req.user!.id, bot) });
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
function webhookFor(bot: BotKey) {
  return (req: Request, res: Response) => {
    if (!webhookSecretMatches(req.headers["x-telegram-bot-api-secret-token"])) return res.status(401).end();
    res.status(200).end();
    handleUpdate(req.body, bot).catch((err) => console.error(`telegram ${bot} webhook error:`, err));
  };
}
export const telegramWebhook = webhookFor("app");
export const telegramVenueWebhook = webhookFor("venue");

/** Settings: "Verify with Telegram" — the bot sends a Share my number button. */
export async function requestTelegramPhone(req: Request, res: Response) {
  if (!botConfigured(botForRole(req.user!.role))) return res.status(503).json({ error: "Telegram isn't set up yet." });
  const sent = await askForPhone(req.user!.id);
  if (!sent) return res.status(409).json({ error: "Connect Telegram first." });
  res.status(200).json({ sent: true });
}

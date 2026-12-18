import type { Request, Response } from "express";
import rateLimit from "express-rate-limit";
import { webhookSecretMatches } from "../services/telegramSecret.js";

const jsonHandler = (message: string) => (req: Request, res: Response) => {
  res.status(429).json({ error: message });
};

/** Baseline for every /api route — catches straightforward flooding/scraping that nothing more specific covers. */
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
  // Telegram delivers every user's bot messages from its own servers, so
  // counting them by IP lets one person's flood block everyone's. They're
  // limited per chat instead (telegram.service.ts chatOverLimit). Only real
  // deliveries carry the secret; anything else is still counted here.
  skip: (req) =>
    req.method === "POST" &&
    (req.path === "/telegram/webhook" || req.path === "/telegram/venue-webhook") &&
    webhookSecretMatches(req.headers["x-telegram-bot-api-secret-token"]),
  handler: jsonHandler("Too many requests. Please try again later."),
});

/** Unauthenticated browsing (public venue listings, invite-link preview) — reachable with no account, so it's the easiest surface to scrape or hammer. */
export const publicLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  handler: jsonHandler("Too many requests. Please slow down and try again shortly."),
});

/** Actions that cost real money or send a real SMS/STK prompt to someone's phone (M-Pesa push, session invites) — tightest limit in the app. */
export const sensitiveActionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: jsonHandler("Too many attempts. Please wait a few minutes before trying again."),
});

/**
 * Invites by phone number, which can each send a text Kicko pays for.
 * Counted per player, so changing networks doesn't reset it. Needs
 * requireAuth to have run first. What each recipient can get is limited
 * separately (inviteMessages.service.ts).
 */
export const inviteLimiter = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  limit: 40,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) => req.user!.id,
  handler: jsonHandler("You've sent a lot of invites today. Try again tomorrow, or share your invite link."),
});

/**
 * "Has my M-Pesa payment arrived yet?" The payment screens ask every 4
 * seconds for up to 3 minutes, about 45 requests per payment, and none of
 * them costs money or sends a prompt. Counted per player, not per IP, so
 * people paying on the same wifi don't block each other. Needs requireAuth
 * to have run first.
 */
export const paymentCheckLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) => req.user!.id,
  handler: jsonHandler("Too many payment checks. Please wait a few minutes."),
});

/**
 * Google place search and map pictures (/api/places/*, venue map.png). Each
 * request can cost Kicko money at Google, so per IP this is tighter than
 * plain browsing. Typing is debounced on the website, so one search is a
 * handful of requests. The daily cap in places.service.ts sits behind this.
 */
export const placesLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: 40,
  standardHeaders: true,
  legacyHeaders: false,
  handler: jsonHandler("Too many place searches. Please wait a few minutes."),
});

/** "Send a test" for push notifications. Counted per person; needs requireAuth first. */
export const pushTestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) => req.user!.id,
  handler: jsonHandler("You've sent a few tests already. Try again in a few minutes."),
});

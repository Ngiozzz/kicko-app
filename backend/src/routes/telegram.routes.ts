import { Router } from "express";
import { requireAuth } from "../middleware/auth.middleware.js";
import { sensitiveActionLimiter } from "../middleware/rateLimit.middleware.js";
import { createTelegramLink, requestTelegramPhone, deleteTelegramLink, getTelegramStatus, telegramVenueWebhook, telegramWebhook } from "../controllers/telegram.controller.js";

const router = Router();

// Called by Telegram itself, checked by its secret header (no Kicko sign-in).
router.post("/webhook", telegramWebhook);
router.post("/venue-webhook", telegramVenueWebhook);

router.get("/status", requireAuth, getTelegramStatus);
router.post("/link", requireAuth, sensitiveActionLimiter, createTelegramLink);
router.delete("/link", requireAuth, deleteTelegramLink);
router.post("/share-phone", requireAuth, sensitiveActionLimiter, requestTelegramPhone);

export default router;

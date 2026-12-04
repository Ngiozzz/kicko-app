import { Router } from "express";
import { requireAuth } from "../middleware/auth.middleware.js";
import { sensitiveActionLimiter } from "../middleware/rateLimit.middleware.js";
import { createInvite, listMyInvites } from "../controllers/invites.controller.js";

const router = Router();

router.use(requireAuth);

router.get("/mine", listMyInvites);
router.post("/", sensitiveActionLimiter, createInvite);

export default router;

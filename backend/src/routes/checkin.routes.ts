import { Router } from "express";
import { requireAuth } from "../middleware/auth.middleware.js";
import { sensitiveActionLimiter } from "../middleware/rateLimit.middleware.js";
import { enterMatchCode, getPlayerCheckIn, reportGameProblem } from "../controllers/checkin.controller.js";

const router = Router();

router.use(requireAuth);

router.post("/enter", sensitiveActionLimiter, enterMatchCode);
router.post("/report", sensitiveActionLimiter, reportGameProblem);
router.get("/:kind(booking|session)/:id", getPlayerCheckIn);

export default router;

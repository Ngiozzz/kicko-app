import { Router } from "express";
import { requireAuth } from "../middleware/auth.middleware.js";
import { listNotifications, markNotificationRead, markAllNotificationsRead } from "../controllers/notifications.controller.js";
import { pushTestLimiter } from "../middleware/rateLimit.middleware.js";
import { getPushKey, subscribePush, unsubscribePush, testPush } from "../controllers/push.controller.js";

const router = Router();

router.use(requireAuth);

router.get("/", listNotifications);
router.get("/push/key", getPushKey);
router.post("/push/subscribe", subscribePush);
router.post("/push/unsubscribe", unsubscribePush);
router.post("/push/test", pushTestLimiter, testPush);
router.patch("/read-all", markAllNotificationsRead);
router.patch("/:id/read", markNotificationRead);

export default router;

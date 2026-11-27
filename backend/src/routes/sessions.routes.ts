import { Router } from "express";
import { optionalAuth, requireAuth } from "../middleware/auth.middleware.js";
import { publicLimiter, sensitiveActionLimiter } from "../middleware/rateLimit.middleware.js";
import {
  cancelSession,
  claimParticipant,
  completeRoster,
  createSession,
  getJoinInfo,
  getSession,
  getSessionsAwaitingMyCompletion,
  getSessionsAwaitingMyDecision,
  getTopUpOwed,
  inviteParticipant,
  joinOpenSession,
  joinViaLink,
  listMySessions,
  listOpenSessions,
  payMyShare,
  payTopUp,
  removeParticipant,
  resplitSession,
  extendRoster,
  proceedToPayment,
  respondToInvite,
  bringTeam,
} from "../controllers/sessions.controller.js";

const router = Router();

// Public — an invite link must be previewable/usable before login. Tightly
// limited since there's no account to throttle by, just token guessing/spam.
router.get("/join-info", publicLimiter, getJoinInfo);
router.post("/join", sensitiveActionLimiter, optionalAuth, joinViaLink);

router.use(requireAuth);

router.post("/", createSession);
router.get("/mine", listMySessions);
router.get("/open", listOpenSessions);
router.get("/awaiting-decision/mine", getSessionsAwaitingMyDecision);
router.get("/awaiting-completion/mine", getSessionsAwaitingMyCompletion);
router.get("/:id", getSession);
router.post("/:id/join-open", sensitiveActionLimiter, joinOpenSession);
router.post("/:id/claim", claimParticipant);
router.post("/:id/invite", sensitiveActionLimiter, inviteParticipant);
router.post("/:id/respond", respondToInvite);
router.post("/:id/bring-team", sensitiveActionLimiter, bringTeam);
router.post("/:id/complete-roster", completeRoster);
router.post("/:id/resplit", resplitSession);
router.post("/:id/extend-roster", extendRoster);
router.post("/:id/proceed-to-payment", proceedToPayment);
router.post("/:id/cancel", cancelSession);
router.get("/:id/topup-owed", getTopUpOwed);
router.post("/:id/pay", sensitiveActionLimiter, payMyShare);
router.post("/:id/pay-topup", sensitiveActionLimiter, payTopUp);
router.delete("/:id/participants/:participantId", removeParticipant);

export default router;

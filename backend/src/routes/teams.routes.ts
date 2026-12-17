import { Router } from "express";
import { requireAuth } from "../middleware/auth.middleware.js";
import { inviteLimiter, publicLimiter, sensitiveActionLimiter } from "../middleware/rateLimit.middleware.js";
import {
  createTeam,
  listMyTeams,
  getTeam,
  updateTeam,
  inviteTeamMember,
  respondToTeamInvite,
  removeTeamMember,
  getTeamJoinInfo,
  joinTeamViaLink,
  resetTeamInviteLink,
  setMemberCanOrganize,
  makeCaptain,
  deleteTeam,
  listTeamGames,
  listTeamPlans,
  createTeamPlan,
  voteTeamPlan,
  bookTeamPlan,
  cancelTeamPlan,
} from "../controllers/teams.controller.js";

const router = Router();

// Public: an invite link has to be previewable before signing in.
router.get("/join-info", publicLimiter, getTeamJoinInfo);

router.use(requireAuth);

router.post("/", createTeam);
router.get("/mine", listMyTeams);
router.post("/join", sensitiveActionLimiter, joinTeamViaLink);
router.get("/:id", getTeam);
router.patch("/:id", updateTeam);
router.delete("/:id", deleteTeam);
router.post("/:id/invite", sensitiveActionLimiter, inviteLimiter, inviteTeamMember);
router.post("/:id/invite-link/reset", resetTeamInviteLink);
router.post("/:id/respond", respondToTeamInvite);
router.patch("/:id/members/:memberId", setMemberCanOrganize);
router.post("/:id/members/:memberId/make-captain", makeCaptain);
router.delete("/:id/members/:memberId", removeTeamMember);
router.get("/:id/games", listTeamGames);
router.get("/:id/plans", listTeamPlans);
router.post("/:id/plans", sensitiveActionLimiter, createTeamPlan);
router.post("/:id/plans/:planId/options/:optionId/vote", voteTeamPlan);
router.post("/:id/plans/:planId/options/:optionId/book", sensitiveActionLimiter, bookTeamPlan);
router.post("/:id/plans/:planId/cancel", cancelTeamPlan);

export default router;

import { Router } from "express";
import { requireAuth } from "../middleware/auth.middleware.js";
import {
  getStats,
  listUsers,
  getUserDetail,
  setUserSuspended,
  listAllVenues,
  getAdminVenue,
  setVenueStatus,
  setVenuePhotos,
  deleteVenue,
  deleteReview,
  dismissReviewFlag,
  createAdmin,
  approveAdmin,
  deleteAdmin,
  getServerLogs,
  getPaymentsOverview,
  getFinanceOverview,
  getFinanceByVenue,
  listAdminTransactions,
  getAdminTransaction,
  listAdminSessions,
  getAdminSession,
  listEmailTemplates,
  updateEmailTemplate,
  resetEmailTemplate,
  previewDraftEmailTemplate,
  sendTestEmailTemplate,
} from "../controllers/admin.controller.js";
import { listHeldPayouts, refundHeldPayout, releaseHeldPayout } from "../controllers/checkin.controller.js";

const router = Router();

router.use(requireAuth);

router.get("/stats", getStats);
router.get("/payouts/held", listHeldPayouts);
router.post("/payouts/:id/release", releaseHeldPayout);
router.post("/payouts/:id/refund", refundHeldPayout);
router.get("/logs", getServerLogs);
router.get("/payments/overview", getPaymentsOverview);
router.get("/finance", getFinanceOverview);
router.get("/finance/venues", getFinanceByVenue);
router.get("/payments/transactions", listAdminTransactions);
router.get("/payments/transactions/:id", getAdminTransaction);
router.get("/payments/sessions", listAdminSessions);
router.get("/payments/sessions/:id", getAdminSession);
router.get("/users", listUsers);
router.get("/users/:id", getUserDetail);
router.patch("/users/:id/suspend", setUserSuspended);
router.patch("/users/:id/approve", approveAdmin);
router.post("/admins", createAdmin);
router.delete("/admins/:id", deleteAdmin);
router.get("/venues", listAllVenues);
router.get("/venues/:id", getAdminVenue);
router.patch("/venues/:id/status", setVenueStatus);
router.patch("/venues/:id/photos", setVenuePhotos);
router.delete("/venues/:id", deleteVenue);
router.delete("/reviews/:id", deleteReview);
router.patch("/reviews/:id/dismiss-flag", dismissReviewFlag);
router.get("/email-templates", listEmailTemplates);
router.patch("/email-templates/:key", updateEmailTemplate);
router.delete("/email-templates/:key", resetEmailTemplate);
router.post("/email-templates/:key/preview-draft", previewDraftEmailTemplate);
router.post("/email-templates/:key/send-test", sendTestEmailTemplate);

export default router;

import express from "express";
import cors from "cors";
import dotenv from "dotenv";

import accountRoutes from "./routes/account.routes.js";
import venuesRoutes from "./routes/venues.routes.js";
import publicRoutes from "./routes/public.routes.js";
import adminRoutes from "./routes/admin.routes.js";
import bookingsRoutes from "./routes/bookings.routes.js";
import paymentsRoutes from "./routes/payments.routes.js";
import { paystackWebhook } from "./controllers/payments.controller.js";
import sessionsRoutes from "./routes/sessions.routes.js";
import settingsRoutes from "./routes/settings.routes.js";
import reviewsRoutes from "./routes/reviews.routes.js";
import managersRoutes from "./routes/managers.routes.js";
import teamsRoutes from "./routes/teams.routes.js";
import tournamentsRoutes from "./routes/tournaments.routes.js";
import checkinRoutes from "./routes/checkin.routes.js";
import notificationsRoutes from "./routes/notifications.routes.js";
import invitesRoutes from "./routes/invites.routes.js";
import placesRoutes from "./routes/places.routes.js";
import telegramRoutes from "./routes/telegram.routes.js";
import { startTelegram } from "./services/telegram.service.js";
import { logPaymentMode } from "./services/stk.service.js";
import { startMatchSessionExpiryJob } from "./jobs/expireMatchSessions.js";
import { startSplitBookingExpiryJob } from "./jobs/expireSplitBookings.js";
import { startResolvePayoutsJob } from "./jobs/resolvePayouts.js";
import { startProcessRefundsJob } from "./jobs/processRefunds.js";
import { startReconcilePaymentsJob } from "./jobs/reconcilePayments.js";
import { startGameReminderJob } from "./jobs/sendGameReminders.js";
import { startReviewRequestJob } from "./jobs/sendReviewRequests.js";
import { requestLogger } from "./middleware/requestLogger.middleware.js";
import { apiLimiter } from "./middleware/rateLimit.middleware.js";
import { catchAsyncErrors, logUnhandledRejections } from "./config/asyncErrors.js";
import { blockSuspendedLogins } from "./services/loginBlock.service.js";

dotenv.config();

catchAsyncErrors();
logUnhandledRejections();

const app = express();

// Render/Railway/etc. sit the app behind a reverse proxy — without this,
// every request looks like it comes from the proxy's own IP and the
// rate limiters below either block everyone together or nobody at all.
app.set("trust proxy", 1);

// ALLOWED_ORIGINS unset (local dev) => allow any origin. Set in production
// to a comma-separated list, e.g. https://kicko-app.co.ke,https://www.kicko-app.co.ke
const allowedOrigins = process.env.ALLOWED_ORIGINS?.split(",").map((o) => o.trim()).filter(Boolean);
app.use(cors(allowedOrigins?.length ? { origin: allowedOrigins } : {}));
// Paystack signs the exact request bytes, so its webhook needs the raw body —
// registered before express.json() parses (and re-serialises) it.
app.post("/api/payments/paystack/webhook", express.raw({ type: "application/json" }), paystackWebhook);
app.use(express.json());
app.use(requestLogger);
app.use("/api", apiLimiter);

// Health check
app.get("/", (req, res) => {
  res.json({ status: "ok", service: "kicko-backend" });
});

// Routes
app.use("/api/account", accountRoutes);
app.use("/api/venues", venuesRoutes);
app.use("/api/public", publicRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/bookings", bookingsRoutes);
app.use("/api/payments", paymentsRoutes);
app.use("/api/sessions", sessionsRoutes);
app.use("/api/settings", settingsRoutes);
app.use("/api/reviews", reviewsRoutes);
app.use("/api/managers", managersRoutes);
app.use("/api/teams", teamsRoutes);
app.use("/api/tournaments", tournamentsRoutes);
app.use("/api/notifications", notificationsRoutes);
app.use("/api/checkin", checkinRoutes);
app.use("/api/invites", invitesRoutes);
app.use("/api/places", placesRoutes);
app.use("/api/telegram", telegramRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: "Route not found." });
});

// Global error handler
app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error(err);
  res.locals.errorDetail = err instanceof Error ? (err.stack ?? err.message) : String(err);
  // Already answered (e.g. the Paystack webhook replies 200 first): nothing left to send.
  if (res.headersSent) return next(err);
  res.status(500).json({ error: "Something went wrong." });
});

const PORT = process.env.PORT || 4001;
app.listen(PORT, () => {
  console.log(`🟢 Kicko backend running on http://localhost:${PORT}`);
  logPaymentMode();
  // Not a job: connecting Telegram has to work even with DISABLE_JOBS=true.
  startTelegram();
  // Local previews share the live database, so the jobs (payouts,
  // reminders, expiries) can be switched off with DISABLE_JOBS=true.
  if (process.env.DISABLE_JOBS === "true") {
    console.log("⏸  Background jobs disabled (DISABLE_JOBS=true)");
    return;
  }
  // Blocks the Supabase login of anyone suspended before suspending did that.
  void blockSuspendedLogins();
  startMatchSessionExpiryJob();
  startSplitBookingExpiryJob();
  startResolvePayoutsJob();
  startReconcilePaymentsJob();
  startProcessRefundsJob();
  startGameReminderJob();
  startReviewRequestJob();
});

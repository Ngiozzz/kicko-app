import { Router } from "express";
import { listPublicVenues, getPublicVenue, listPublicVenuesAvailability, getPublicVenueAvailability, getPublicVenueReviews } from "../controllers/public.controller.js";
import { getPublicInvite } from "../controllers/invites.controller.js";
import { venueMap } from "../controllers/places.controller.js";
import { placesLimiter, publicLimiter } from "../middleware/rateLimit.middleware.js";

// No requireAuth anywhere in this file — these are the only endpoints in the
// backend meant to be reachable without a login, so they exist separately
// from venues.routes.ts/reviews.routes.ts rather than toggling auth on those.
// Tighter rate limit than the rest of the API for the same reason: no login
// wall means no account to throttle by, just the IP.
const router = Router();
router.use(publicLimiter);

router.get("/venues", listPublicVenues);
router.get("/venues-availability", listPublicVenuesAvailability);
router.get("/venues/:id", getPublicVenue);
router.get("/venues/:id/availability", getPublicVenueAvailability);
router.get("/venues/:id/reviews", getPublicVenueReviews);
router.get("/invites/:code", getPublicInvite);
// Mounted after publicLimiter, so both limits apply.
router.get("/venues/:id/map.png", placesLimiter, venueMap);

export default router;

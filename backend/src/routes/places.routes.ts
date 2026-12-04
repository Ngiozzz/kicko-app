import { Router } from "express";
import { placesLimiter } from "../middleware/rateLimit.middleware.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { pinLocation, pinPreview, placesAutocomplete, placeDetails } from "../controllers/places.controller.js";

// No requireAuth: place search is used by visitors too (see places.controller.ts).
const router = Router();
router.use(placesLimiter);

router.get("/autocomplete", placesAutocomplete);
router.get("/details/:placeId", placeDetails);
// Owners pinning a venue (signed in).
router.post("/pin", requireAuth, pinLocation);
router.get("/preview.png", requireAuth, pinPreview);

export default router;

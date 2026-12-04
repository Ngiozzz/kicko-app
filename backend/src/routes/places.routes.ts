import { Router } from "express";
import { placesLimiter } from "../middleware/rateLimit.middleware.js";
import { placesAutocomplete, placeDetails } from "../controllers/places.controller.js";

// No requireAuth: place search is used by visitors too (see places.controller.ts).
const router = Router();
router.use(placesLimiter);

router.get("/autocomplete", placesAutocomplete);
router.get("/details/:placeId", placeDetails);

export default router;

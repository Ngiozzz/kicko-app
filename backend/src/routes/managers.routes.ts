import { Router } from "express";
import { requireAuth } from "../middleware/auth.middleware.js";
import { listManagers, createManager, deleteManager, getManager, updateManager, resetManagerPassword } from "../controllers/managers.controller.js";

const router = Router();

router.use(requireAuth);

router.get("/", listManagers);
router.post("/", createManager);
router.get("/:id", getManager);
router.patch("/:id", updateManager);
router.post("/:id/password", resetManagerPassword);
router.delete("/:id", deleteManager);

export default router;

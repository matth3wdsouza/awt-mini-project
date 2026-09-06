import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import * as ctrl from "../controllers/menu.controller";

const router = Router();

// GET is open to all authenticated roles (waiters need the menu to place orders).
router.get("/", authenticate, ctrl.list);
router.get("/:id", authenticate, ctrl.getById);

// POST / PATCH / DELETE are manager only.
router.post("/", authenticate, authorize("manager"), ctrl.create);
router.patch("/:id", authenticate, authorize("manager"), ctrl.update);
router.delete("/:id", authenticate, authorize("manager"), ctrl.remove);

export default router;


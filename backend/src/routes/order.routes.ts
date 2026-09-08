import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { ownership } from "../middleware/ownership";
import * as ctrl from "../controllers/order.controller";

const router = Router();

// All three roles hit the SAME order document, so route-level guards only
// gate access broadly. Field-level authorization (ownership, "while placed",
// the unitPrice/status whitelist) is enforced in order.service — never
// declared here as an `if` (brief §9.1).

// GET /report MUST come before GET /:id, or Express matches "report" as an id.
router.get("/report", authenticate, authorize("manager"), ctrl.report);

// Create an order — waiter and manager. (Kitchen is route-gated off.)
router.post("/", authenticate, authorize("waiter", "manager"), ctrl.create);

// Kitchen board feed — open to every authenticated role. Reads have no
// ownership scoping by design (DESIGN.md / SECURITY.md IDOR decision).
router.get("/", authenticate, ctrl.list);
router.get("/:id", authenticate, ctrl.getById);

// Line-item writes: scoped to the creating waiter while `placed` (ownership
// middleware), manager always. Kitchen is denied at route level.
router.post("/:id/items", authenticate, authorize("waiter", "manager"), ownership, ctrl.addItem);
router.patch("/:id/items/:itemId", authenticate, authorize("waiter", "manager"), ownership, ctrl.updateItem);
router.delete("/:id/items/:itemId", authenticate, authorize("waiter", "manager"), ownership, ctrl.removeItem);

// State machine advancement — kitchen and manager only.
router.patch("/:id/status", authenticate, authorize("kitchen", "manager"), ctrl.advanceStatus);

export default router;
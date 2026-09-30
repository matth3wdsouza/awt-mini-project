import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { ownership } from "../middleware/ownership";
import { conditionalBoard } from "../middleware/conditional";
import {
  validate,
  forbidExtraKeys,
  requirePositiveInt,
  requireString,
  optionalString,
  optionalPositiveInt,
  optionalNonNegativeNumber,
  requireStatus,
  validOrderItems,
} from "../middleware/validate";
import * as ctrl from "../controllers/order.controller";

const router = Router();

// All three roles hit the SAME order document, so route-level guards only
// gate access broadly. Field-level authorization (ownership, "while placed",
// the unitPrice/status whitelist) is enforced in order.service — never
// declared here as an `if` (brief §9.1).
//
// validate() runs before ownership so malformed bodies are rejected with 422
// without paying for an ownership database lookup.

// GET /report MUST come before GET /:id, or Express matches "report" as an id.
router.get("/report", authenticate, authorize("manager"), ctrl.report);

// Create an order — waiter and manager. (Kitchen is route-gated off.)
// forbidExtraKeys runs AFTER validate so malformed bodies stay 422 while
// well-formed-but-extra fields get the 403 the brief's transcript demands.
router.post(
  "/",
  authenticate,
  authorize("waiter", "manager"),
  validate(requirePositiveInt("tableNumber"), validOrderItems),
  forbidExtraKeys("tableNumber", "items"),
  ctrl.create,
);

// Kitchen board feed — open to every authenticated role. Reads have no
// ownership scoping by design (DESIGN.md / SECURITY.md IDOR decision).
router.get("/", authenticate, conditionalBoard, ctrl.list);
router.get("/:id", authenticate, ctrl.getById);

// Line-item writes: scoped to the creating waiter while `placed` (ownership
// middleware), manager always. Kitchen is denied at route level.
router.post(
  "/:id/items",
  authenticate,
  authorize("waiter", "manager"),
  validate(requireString("menuItem"), requirePositiveInt("quantity"), optionalString("notes")),
  forbidExtraKeys("menuItem", "quantity", "notes"),
  ownership,
  ctrl.addItem,
);
router.patch(
  "/:id/items/:itemId",
  authenticate,
  authorize("waiter", "manager"),
  validate(optionalPositiveInt("quantity"), optionalString("notes"), optionalNonNegativeNumber("unitPrice")),
  forbidExtraKeys("quantity", "notes", "unitPrice"),
  ownership,
  ctrl.updateItem,
);
router.delete(
  "/:id/items/:itemId",
  authenticate,
  authorize("waiter", "manager"),
  forbidExtraKeys(),
  ownership,
  ctrl.removeItem,
);

// State machine advancement — kitchen and manager only.
router.patch(
  "/:id/status",
  authenticate,
  authorize("kitchen", "manager"),
  validate(requireStatus("status")),
  forbidExtraKeys("status"),
  ctrl.advanceStatus,
);

export default router;
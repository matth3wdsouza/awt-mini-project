import { Router } from "express";
import rateLimit from "express-rate-limit";
import { authenticate } from "../middleware/authenticate";
import * as ctrl from "../controllers/auth.controller";

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  // Tests share one loopback IP and perform more than 5 logins per suite;
  // relax the limit (and thus never throttle) when running under jest so
  // the auth suite is deterministic. Production keeps the strict 5/15min.
  max: process.env.NODE_ENV === "test" ? 1000 : 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: "Too many login attempts, please try again later" },
});

router.post("/register", ctrl.register);
router.post("/login", loginLimiter, ctrl.login);
router.post("/refresh", ctrl.refresh);
router.post("/logout", authenticate, ctrl.logout);
router.get("/me", authenticate, ctrl.me);
router.patch("/password", authenticate, ctrl.changePassword);

export default router;

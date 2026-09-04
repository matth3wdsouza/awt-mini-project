import { Router } from "express";

const router = Router();

// TODO: auth endpoints — identical across all seven projects.
//
//   POST /register    -> 201, 409 (email taken), 422 (weak password)
//   POST /login       -> 200 + tokens, 401             [rate-limited]
//   POST /refresh     -> 200 + new access token, 401
//   POST /logout      -> 204
//   GET  /me          -> 200 current user, 401        [authenticate]
//   PATCH /password   -> 204, 401                      [authenticate]
//
// router.post("/register", rateLimit, ctrl.register);
// router.post("/login",    rateLimit, ctrl.login);

export default router;

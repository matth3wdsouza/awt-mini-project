import { Router } from "express";

const router = Router();

// TODO: full CRUD on /api/menu.
//
// GET is open to all authenticated roles (waiters need the menu to place orders).
// POST / PATCH / DELETE are manager only.
//
// router.get("/",    authenticate, ctrl.list);
// router.get("/:id", authenticate, ctrl.getById);
// router.post("/",    authenticate, authorize("manager"), ctrl.create);
// router.patch("/:id",authenticate, authorize("manager"), ctrl.update);
// router.delete("/:id",authenticate, authorize("manager"), ctrl.remove);

export default router;

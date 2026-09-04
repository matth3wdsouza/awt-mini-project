import { Router } from "express";

const router = Router();

// NOTE for this project: all three roles hit the SAME order document.
// Route-level role checks are NOT enough — field-level whitelists are
// enforced in order.service. Route guards here only gate access broadly.
//
// TODO:
//   GET  /report            -> end-of-day summary (event-loop evidence)
//   POST /                  -> create order          [waiter, manager]
//   GET  /?status=preparing -> kitchen board feed    [kitchen, manager, waiter]
//   GET  /:id               -> read order            [all, ownership?]
//   POST /:id/items         -> add line  [waiter while placed, manager]
//   PATCH /:id/items/:itemId-> edit line [waiter while placed, manager]
//   DELETE /:id/items/:itemId-> remove line [waiter while placed, manager]
//   PATCH /:id/status       -> advance machine  [kitchen, manager]
//
export default router;

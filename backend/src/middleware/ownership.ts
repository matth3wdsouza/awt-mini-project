import { Request, Response, NextFunction } from "express";
import { OrderModel } from "../models/order.model";

// IDOR guard — mounted on the order write routes: item-write endpoints
// (POST /:id/items, PATCH/DELETE /:id/items/:itemId) and anything else that
// mutates a specific order. Runs between authenticate and the controller.
//
// Decision (DESIGN.md / SECURITY.md):
//   - reads are OPEN across waiters (covering a colleague's table is the job)
//   - WRITES are scoped to the creating waiter: creator matches req.user.sub
// Managers are gated by authorize() before reaching here; kitchen must pass
// the field whitelist in order.service for any write it makes. So the only
// role this check really protects against is a waiter writing another
// waiter's order — 403 on mismatch.
export const ownership = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  if (req.user?.role !== "waiter") return next();

  // try/catch is required: Express 4 does not forward rejected promises from
  // async middleware to the error handler automatically.
  try {
    const order = await OrderModel.findById(req.params.id).select("createdBy");
    if (!order) {
      return res.status(404).json({ success: false, error: "Order not found" });
    }

    if (order.createdBy.toString() !== req.user.sub) {
      return res.status(403).json({ success: false, error: "Forbidden" });
    }
  } catch (err) {
    return next(err);
  }

  next();
};
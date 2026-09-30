import { Request, Response, NextFunction } from "express";
import * as orderService from "../services/order.service";
import type { OrderStatus } from "../../../shared/types";

// Build the Performer (who + what role) from the verified JWT. The service
// layer owns every authorization decision beyond "is the route even public"
// (ownership, "while placed", the field whitelist) — nothing role-shaped
// lives in this controller (brief §12.1).
const performerOf = (req: Request) => ({
  userId: req.user!.sub,
  role: req.user!.role,
  email: req.user!.email, // audit name for statusHistory / priceOverrides
});

const ORDER_STATUSES: OrderStatus[] = ["placed", "preparing", "served", "paid"];

export const create = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { tableNumber, items } = req.body;
    const order = await orderService.create({ tableNumber, items }, performerOf(req));
    res.status(201).json({ success: true, data: order });
  } catch (err) {
    next(err);
  }
};

export const list = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const raw = req.query.status;
    const status: OrderStatus | undefined = ORDER_STATUSES.includes(raw as OrderStatus)
      ? (raw as OrderStatus)
      : undefined;

    const orders = await orderService.list(status);
    res.setHeader("X-Total-Count", orders.length.toString());
    res.json({ success: true, data: orders });
  } catch (err) {
    next(err);
  }
};

export const getById = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const order = await orderService.getById(req.params.id);
    res.json({ success: true, data: order });
  } catch (err) {
    next(err);
  }
};

export const addItem = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { menuItem, quantity, notes } = req.body;
    const order = await orderService.addItem(
      req.params.id,
      { menuItem, quantity, notes },
      performerOf(req),
    );
    res.status(201).json({ success: true, data: order });
  } catch (err) {
    next(err);
  }
};

export const updateItem = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { quantity, notes, unitPrice } = req.body;
    const order = await orderService.updateItem(
      req.params.id,
      req.params.itemId,
      { quantity, notes, unitPrice },
      performerOf(req),
    );
    res.json({ success: true, data: order });
  } catch (err) {
    next(err);
  }
};

export const removeItem = async (req: Request, res: Response, next: NextFunction) => {
  try {
    await orderService.removeItem(req.params.id, req.params.itemId, performerOf(req));
    res.status(204).send();
  } catch (err) {
    next(err);
  }
};

export const advanceStatus = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const order = await orderService.advanceStatus(
      req.params.id,
      req.body.status,
      performerOf(req),
    );
    res.json({ success: true, data: order });
  } catch (err) {
    next(err);
  }
};

// End-of-day summary. mode=sync exercises the blocking JS loop, mode=async
// (default) the aggregation pipeline. durationMs is measured here so the
// event-loop evidence can be read directly off the response.
export const report = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const mode = req.query.mode === "sync" ? "sync" : "async";
    const t0 = performance.now();
    const result =
      mode === "sync" ? await orderService.syncReport() : await orderService.asyncReport();
    res.json({ success: true, data: { ...result, durationMs: performance.now() - t0 } });
  } catch (err) {
    next(err);
  }
};
import { Request, Response, NextFunction } from "express";

// Hand-rolled request-body validators (brief §9 layout: middleware/validate.ts).
// Structural shape only — malformed bodies get 422 before they touch the
// service. Business rules (menu availability, state transitions, per-role
// field whitelists) stay in the service layer, which is the authority. No
// validation library: a tiny factory over plain predicate functions.

type Check = (body: Record<string, unknown>) => string | undefined;

export function validate(...checks: Check[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    for (const check of checks) {
      const err = check(req.body);
      if (err) {
        return res
          .status(422)
          .json({ success: false, error: err, code: "VALIDATION_ERROR" });
      }
    }
    next();
  };
}

// ─── primitives ────────────────────────────────────────────

const isNonEmptyString = (v: unknown): v is string =>
  typeof v === "string" && v.trim().length > 0;

const isPositiveInt = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v) && v > 0;

export const requireString =
  (...fields: string[]): Check =>
  (body) => {
    for (const f of fields) {
      if (!isNonEmptyString(body[f])) return `${f} must be a non-empty string`;
    }
    return undefined;
  };

export const optionalString =
  (...fields: string[]): Check =>
  (body) => {
    for (const f of fields) {
      if (body[f] !== undefined && typeof body[f] !== "string") {
        return `${f} must be a string`;
      }
    }
    return undefined;
  };

export const requirePositiveInt =
  (...fields: string[]): Check =>
  (body) => {
    for (const f of fields) {
      if (!isPositiveInt(body[f])) return `${f} must be a positive integer`;
    }
    return undefined;
  };

export const optionalPositiveInt =
  (...fields: string[]): Check =>
  (body) => {
    for (const f of fields) {
      if (body[f] !== undefined && !isPositiveInt(body[f])) {
        return `${f} must be a positive integer`;
      }
    }
    return undefined;
  };

export const optionalNonNegativeNumber =
  (...fields: string[]): Check =>
  (body) => {
    for (const f of fields) {
      const v = body[f];
      if (v !== undefined && (typeof v !== "number" || isNaN(v) || v < 0)) {
        return `${f} must be a non-negative number`;
      }
    }
    return undefined;
  };

export const requireStatus =
  (field = "status"): Check =>
  (body) => {
    const v = body[field];
    if (typeof v !== "string" || !["placed", "preparing", "served", "paid"].includes(v)) {
      return `${field} must be one of placed, preparing, served, paid`;
    }
    return undefined;
  };

// ─── order-specific shapes ─────────────────────────────────

// POST /api/orders body: { tableNumber, items: [{ menuItem, quantity, notes? }] }
export const validOrderItems: Check = (body) => {
  if (!Array.isArray(body.items)) return "items must be an array";
  for (const [i, line] of body.items.entries()) {
    if (!isNonEmptyString(line?.menuItem)) {
      return `items[${i}].menuItem must be a non-empty string`;
    }
    if (!isPositiveInt(line?.quantity)) {
      return `items[${i}].quantity must be a positive integer`;
    }
  }
  return undefined;
};
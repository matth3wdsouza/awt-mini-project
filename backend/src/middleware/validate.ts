import { Request, Response, NextFunction } from "express";

// TODO: per-route request body validators (no zod needed; hand-rolled)
// Reject with 422 on malformed bodies, 400 on structurally-bad requests.
export const validate = (
  _req: Request,
  _res: Response,
  next: NextFunction,
) => {
  next();
};

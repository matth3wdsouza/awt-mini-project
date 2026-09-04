import { Request, Response, NextFunction } from "express";
import type { Role } from "../../../shared/types";

// TODO: reject with 403 when req.user.role is not in the allowed list
// NOTE: this is a route-level role gate. The project's field-level
// whitelist lives in the service layer (see order.service.ts).
export const authorize =
  (...roles: Role[]) =>
  (_req: Request, _res: Response, next: NextFunction) => {
    next();
  };

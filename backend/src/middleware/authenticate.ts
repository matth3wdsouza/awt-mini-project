import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import type { Role } from "../../../shared/types";

declare global {
  namespace Express {
    interface Request {
      user?: {
        sub: string;
        role: Role;
      };
    }
  }
}

// TODO: verify JWT against JWT_SECRET, decode { sub, role }, attach to req.user
// TODO: issue 401 (NOT 403) when token is missing / invalid / expired
export const authenticate = (
  _req: Request,
  _res: Response,
  next: NextFunction,
) => {
  next();
};

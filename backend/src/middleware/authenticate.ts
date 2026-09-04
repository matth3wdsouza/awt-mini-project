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

// Verify JWT, decode { sub, role }, attach to req.user.
// 401 (NOT 403) when token is missing / invalid / expired.
export const authenticate = (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  const header = req.headers.authorization;

  if (!header?.startsWith("Bearer ")) {
    return res.status(401).json({ success: false, error: "No token provided" });
  }

  try {
    const token = header.slice(7);
    const payload = jwt.verify(token, process.env.JWT_SECRET!) as { sub: string; role: Role };
    req.user = { sub: payload.sub, role: payload.role };
    next();
  } catch {
    return res.status(401).json({ success: false, error: "Invalid or expired token" });
  }
};

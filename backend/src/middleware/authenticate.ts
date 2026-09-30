import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { UserModel } from "../models/user.model";
import type { Role } from "../../../shared/types";

declare global {
  namespace Express {
    interface Request {
      user?: {
        sub: string;
        role: Role;
        email?: string;
      };
    }
  }
}

// Verify JWT, decode { sub, role, email }, attach to req.user.
// 401 (NOT 403) when token is missing / invalid / expired.
export const authenticate = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  const header = req.headers.authorization;

  if (!header?.startsWith("Bearer ")) {
    return res.status(401).json({ success: false, error: "No token provided" });
  }

  let payload: { sub: string; role: Role; email?: string };
  try {
    const token = header.slice(7);
    payload = jwt.verify(token, process.env.JWT_SECRET!) as typeof payload;
  } catch {
    return res.status(401).json({ success: false, error: "Invalid or expired token" });
  }

  // Account-level guard: a valid token must not outlive its account. A user
  // flipped to isActive:false loses access at the auth boundary immediately,
  // not at the token's natural expiry.
  try {
    const account = await UserModel.findById(payload.sub).select({ isActive: 1 }).lean();
    if (!account) {
      return res.status(401).json({ success: false, error: "Account not found" });
    }
    if (!account.isActive) {
      return res.status(401).json({ success: false, error: "Account deactivated" });
    }
  } catch (err) {
    return next(err);
  }

  req.user = { sub: payload.sub, role: payload.role, email: payload.email };
  next();
};
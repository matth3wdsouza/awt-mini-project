import { randomUUID } from "crypto";
import { Request, Response, NextFunction } from "express";

// Log method, path, status, and duration. Never log a token or a password.
// X-Request-Id gives every response a traceable id (the brief §8 #2 wants at
// least two meaningful custom headers; this is the second, after X-Total-Count).
export const requestLogger = (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  const requestId =
    (req.headers["x-request-id"] as string) || randomUUID();
  res.setHeader("X-Request-Id", requestId);

  const started = Date.now();
  res.on("finish", () => {
    const duration = Date.now() - started;
    console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${duration}ms ${requestId}`);
  });

  next();
};

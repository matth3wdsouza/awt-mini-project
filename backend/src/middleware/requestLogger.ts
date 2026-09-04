import { Request, Response, NextFunction } from "express";

const SENSITIVE = ["authorization", "cookie", "password", "passwordhash", "token"];

const redact = (key: string) => SENSITIVE.includes(key.toLowerCase());

// Log method, path, status, and duration. Never log a token or a password.
export const requestLogger = (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  if (req.headers && redact("authorization") && req.headers.authorization) {
    req.headers.authorization = "[REDACTED]";
  }

  const started = Date.now();
  res.on("finish", () => {
    const duration = Date.now() - started;
    console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${duration}ms`);
  });

  next();
};

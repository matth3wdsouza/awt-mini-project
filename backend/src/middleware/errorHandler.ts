import { Request, Response, NextFunction } from "express";
import { AppError } from "../../../shared/types";

// Single consistent error shape across every endpoint.
// Note: 401 vs 403 discipline lives here and in middleware.
export const errorHandler = (
  err: unknown,
  _req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction,
) => {
  if (err instanceof AppError) {
    res
      .status(err.statusCode)
      .json({ success: false, error: err.message, code: err.code });
    return;
  }

  // Mongoose validation errors -> 422
  if (err instanceof Error && err.name === "ValidationError") {
    res.status(422).json({ success: false, error: err.message, code: "VALIDATION_ERROR" });
    return;
  }

  // Body-parser errors — express.json() throws a SyntaxError with status 400
  // for malformed JSON payloads. Map it explicitly so malformed bodies return
  // a client error (400) instead of falling through to the generic 500.
  if (err instanceof SyntaxError && (err as { status?: number }).status === 400) {
    res.status(400).json({ success: false, error: "Invalid JSON in request body", code: "BAD_REQUEST" });
    return;
  }

  console.error("Unhandled error:", err);
  res.status(500).json({ success: false, error: "Internal server error" });
};

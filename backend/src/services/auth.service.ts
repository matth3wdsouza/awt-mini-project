import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { UserModel } from "../models/user.model";
import type { RegisterBody, LoginBody, ChangePasswordBody, UserDoc, AuthResponse } from "../../../shared/types";
import { AppError, ConflictError, NotFoundError, ValidationError } from "../../../shared/types";

// Runtime type guard. Mongoose does NOT reject an object like
// {"$ne": null} for a String field — it casts through and matches
// arbitrary documents. The schema is NOT a sanitizer. Reject any
// non-string credential before it can reach a query filter.
const isString = (v: unknown): v is string => typeof v === "string";

export async function register(body: RegisterBody): Promise<UserDoc> {
  // Self-registration must never grant a privileged role. Waiter is the only
  // role created through the public endpoint; kitchen and manager accounts
  // are created by the seed script (see seed.ts / README), never by a client.
  if (body.role && body.role !== "waiter") {
    throw new AppError("Privileged roles cannot be self-registered", 403);
  }

  if (!isString(body.email) || !isString(body.password)) {
    throw new ValidationError("Email and password are required");
  }

  // Validate cheap inputs before touching the DB.
  if (body.password.length < 8) throw new ValidationError("Password must be at least 8 characters");

  const existing = await UserModel.findOne({ email: body.email.toLowerCase() });
  if (existing) throw new ConflictError("Email already registered");

  const user = new UserModel({
    email: body.email,
    passwordHash: body.password,
    role: "waiter",
  });

  try {
    await user.save();
  } catch (err) {
    // Race (check-then-insert): a concurrent registration with the same email
    // trips the unique index (MongoServerError code 11000) instead of the
    // pre-check above. Recognise it as a 409 CONFLICT, never the generic 500.
    if ((err as { code?: number }).code === 11000) {
      throw new ConflictError("Email already registered");
    }
    throw err;
  }
  return user.toJSON() as UserDoc;
}

export async function login(body: LoginBody): Promise<AuthResponse & { refreshToken: string }> {
  // Same NoSQL-injection guard as register: reject non-string credentials
  // before they reach the query filter.
  if (!isString(body.email) || !isString(body.password)) {
    throw new ValidationError("Email and password are required");
  }

  const FAIL = new AppError("Invalid credentials", 401);

  const user = await UserModel.findOne({ email: body.email }).select("+passwordHash");
  if (!user) throw FAIL;

  const match = await bcrypt.compare(body.password, user.passwordHash!);
  if (!match) throw FAIL;

  user.lastLoginAt = new Date();
  await user.save();

  const accessToken = jwt.sign(
    { sub: user._id, role: user.role, email: user.email },
    process.env.JWT_SECRET!,
    { expiresIn: "15m" },
  );

  const refreshToken = jwt.sign(
    { sub: user._id, version: user.refreshTokenVersion },
    process.env.JWT_REFRESH_SECRET!,
    { expiresIn: "7d" },
  );

  return { accessToken, refreshToken, user: user.toJSON() as UserDoc };
}

export async function refresh(
  token: string,
): Promise<{ accessToken: string; refreshToken: string }> {
  let payload: { sub: string; version: number };

  try {
    payload = jwt.verify(token, process.env.JWT_REFRESH_SECRET!) as typeof payload;
  } catch {
    throw new AppError("Invalid or expired refresh token", 401);
  }

  const user = await UserModel.findById(payload.sub);
  if (!user) throw new AppError("Invalid or expired refresh token", 401);

  if (payload.version !== user.refreshTokenVersion) {
    throw new AppError("Session invalidated — please log in again", 401);
  }

  // Rotation: bump the version so this token is immediately stale, then
  // issue a fresh refresh token carrying the new version. No token store
  // needed — the version number is the single rotating credential.
  user.refreshTokenVersion += 1;
  await user.save();

  const accessToken = jwt.sign(
    { sub: user._id, role: user.role, email: user.email },
    process.env.JWT_SECRET!,
    { expiresIn: "15m" },
  );

  const refreshToken = jwt.sign(
    { sub: user._id, version: user.refreshTokenVersion },
    process.env.JWT_REFRESH_SECRET!,
    { expiresIn: "7d" },
  );

  return { accessToken, refreshToken };
}

export async function logout(userId: string): Promise<void> {
  await UserModel.findByIdAndUpdate(userId, { $inc: { refreshTokenVersion: 1 } });
}

export async function getMe(userId: string): Promise<UserDoc> {
  const user = await UserModel.findById(userId);
  if (!user) throw new NotFoundError("User");
  return user.toJSON() as UserDoc;
}

export async function changePassword(userId: string, body: ChangePasswordBody): Promise<void> {
  const user = await UserModel.findById(userId).select("+passwordHash");
  if (!user) throw new NotFoundError("User");

  const match = await bcrypt.compare(body.currentPassword, user.passwordHash!);
  if (!match) throw new AppError("Current password is incorrect", 401);

  user.passwordHash = body.newPassword;
  user.refreshTokenVersion += 1;
  await user.save();
}

import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { UserModel } from "../models/user.model";
import type { RegisterBody, LoginBody, UserDoc, AuthResponse } from "../../../shared/types";
import { AppError, ConflictError, ValidationError } from "../../../shared/types";

export async function register(body: RegisterBody): Promise<UserDoc> {
  const existing = await UserModel.findOne({ email: body.email.toLowerCase() });
  if (existing) throw new ConflictError("Email already registered");

  if (body.password.length < 8) throw new ValidationError("Password must be at least 8 characters");

  const user = new UserModel({
    email: body.email,
    passwordHash: body.password,
    role: body.role,
  });

  await user.save();
  return user.toJSON() as UserDoc;
}

export async function login(body: LoginBody): Promise<AuthResponse & { refreshToken: string }> {
  const FAIL = new AppError("Invalid credentials", 401);

  const user = await UserModel.findOne({ email: body.email }).select("+passwordHash");
  if (!user) throw FAIL;

  const match = await bcrypt.compare(body.password, user.passwordHash!);
  if (!match) throw FAIL;

  user.lastLoginAt = new Date();
  await user.save();

  const accessToken = jwt.sign(
    { sub: user._id, role: user.role },
    process.env.JWT_SECRET!,
    { expiresIn: "15m" },
  );

  const refreshToken = jwt.sign(
    { sub: user._id, version: user.refreshTokenVersion },
    process.env.REFRESH_SECRET!,
    { expiresIn: "7d" },
  );

  return { accessToken, refreshToken, user: user.toJSON() as UserDoc };
}

import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import request from "supertest";
import app from "../src/app";
import { UserModel } from "../src/models/user.model";
import type { Role } from "../../shared/types";

let mongo: MongoMemoryServer | null = null;

beforeAll(async () => {
  process.env.NODE_ENV = "test";
  process.env.JWT_SECRET = "test-jwt-secret";
  process.env.JWT_REFRESH_SECRET = "test-refresh-secret";
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

export { app };

export async function loginAs(role: Role): Promise<string> {
  const email = `${role}-${Date.now()}@test.com`;
  const password = "Password1!";

  if (role === "waiter") {
    // Waiters can use the public register route.
    await request(app)
      .post("/api/auth/register")
      .send({ email, password, role });
  } else {
    // Privileged roles cannot self-register (403 by design), so create them
    // directly in the DB — mirroring what seed.ts does in production. This
    // keeps the suite an honest test of the system.
    const user = new UserModel({ email, passwordHash: password, role });
    await user.save();
  }

  const res = await request(app)
    .post("/api/auth/login")
    .send({ email, password });

  return res.body.data.accessToken as string;
}

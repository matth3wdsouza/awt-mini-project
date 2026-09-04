import dotenv from "dotenv";
dotenv.config();

import connectDB from "./src/db";
import { UserModel } from "./src/models/user.model";
import { MenuItemModel } from "./src/models/menuItem.model";

// Seeds one user per role + a starter menu. Credentials printed to
// the console and documented in README.md.
const run = async () => {
  await connectDB();

  // TODO: seed users — one per role (waiter, kitchen, manager).
  // Use the auth.service hashing path so passwords match login.
  // await UserModel.create([...]);

  // TODO: seed a few menu items.
  // await MenuItemModel.create([...]);

  console.log("Seed complete");
  process.exit(0);
};

run().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});

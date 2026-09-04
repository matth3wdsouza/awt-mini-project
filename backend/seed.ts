import dotenv from "dotenv";
dotenv.config();

import connectDB from "./src/db";
import { UserModel } from "./src/models/user.model";
import { MenuItemModel } from "./src/models/menuItem.model";

// Seeds one user per role + a starter menu. Credentials are printed to
// the console and documented in README.md.
//
// NOTE: seed associates users via create() rather than auth.service.register()
// because register() intentionally refuses privileged roles (403). The
// pre-save hook on UserModel hashes the password, so login works normally.

const users = [
  { email: "waiter@example.com", password: "waiter123", role: "waiter" as const },
  { email: "kitchen@example.com", password: "kitchen123", role: "kitchen" as const },
  { email: "manager@example.com", password: "manager123", role: "manager" as const },
];

const menuItems = [
  { name: "Margherita Pizza", category: "Mains", price: 9.5 },
  { name: "Caesar Salad", category: "Starters", price: 6.0 },
  { name: "Mushroom Risotto", category: "Mains", price: 11.0 },
  { name: "Tiramisu", category: "Desserts", price: 4.5 },
  { name: "Espresso", category: "Drinks", price: 2.5 },
  { name: "Grilled Salmon", category: "Mains", price: 14.0 },
];

const run = async () => {
  await connectDB();

  // Users — create() (not findOneAndUpdate) so the pre("save") bcrypt hook
  // runs and hashes the password. Upsert-style: skip emails already present
  // so the script is re-runnable.
  for (const u of users) {
    const existing = await UserModel.findOne({ email: u.email });
    if (existing) continue;
    await UserModel.create({ email: u.email, passwordHash: u.password, role: u.role });
  }

  // Menu items — upsert by name.
  for (const m of menuItems) {
    await MenuItemModel.findOneAndUpdate(
      { name: m.name },
      { $setOnInsert: m },
      { upsert: true },
    );
  }

  console.log("\nSeeded accounts (also in README.md):");
  for (const u of users) {
    console.log(`  ${u.role.padEnd(8)} ${u.email} / ${u.password}`);
  }
  console.log(`\nSeeded ${menuItems.length} menu items.`);
  console.log("Seed complete");
  process.exit(0);
};

run().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
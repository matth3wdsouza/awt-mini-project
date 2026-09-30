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
  // Starters
  { name: "Paneer Tikka", category: "Starters", price: 220 },
  { name: "Chicken Seekh Kebab", category: "Starters", price: 260 },
  { name: "Vegetable Samosa", category: "Starters", price: 120 },
  { name: "Tandoori Mushrooms", category: "Starters", price: 180 },

  // Mains
  { name: "Butter Chicken", category: "Mains", price: 340 },
  { name: "Chicken Biryani", category: "Mains", price: 280 },
  { name: "Paneer Butter Masala", category: "Mains", price: 300 },
  { name: "Dal Makhani", category: "Mains", price: 220 },
  { name: "Lamb Rogan Josh", category: "Mains", price: 380 },
  { name: "Fish Curry", category: "Mains", price: 350 },

  // Breads & Sides
  { name: "Garlic Naan", category: "Breads", price: 60 },
  { name: "Butter Naan", category: "Breads", price: 50 },
  { name: "Tandoori Roti", category: "Breads", price: 40 },
  { name: "Jeera Rice", category: "Breads", price: 80 },
  { name: "Raita", category: "Breads", price: 50 },

  // Desserts
  { name: "Gulab Jamun", category: "Desserts", price: 120 },
  { name: "Rasmalai", category: "Desserts", price: 140 },
  { name: "Kheer", category: "Desserts", price: 100 },

  // Drinks
  { name: "Masala Chai", category: "Drinks", price: 50 },
  { name: "Mango Lassi", category: "Drinks", price: 90 },
  { name: "Sweet Lassi", category: "Drinks", price: 80 },
  { name: "Cold Coffee", category: "Drinks", price: 110 },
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

  // Clear old menu items not in the new list (ids that remain after upsert
  // are the ones we want; everything else is legacy).
  const newNames = menuItems.map((m) => m.name);
  await MenuItemModel.deleteMany({ name: { $nin: newNames } });

  // Menu items — upsert by name, updating price/category if changed.
  for (const m of menuItems) {
    await MenuItemModel.findOneAndUpdate(
      { name: m.name },
      { $set: m },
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
import request from "supertest";
import mongoose from "mongoose";
import { app, loginAs } from "./setup";
import { MenuItemModel } from "../src/models/menuItem.model";

describe("Menu Routes — Member 3 CRUD & Permissions", () => {
  let waiterToken: string;
  let kitchenToken: string;
  let managerToken: string;

  beforeAll(async () => {
    waiterToken = await loginAs("waiter");
    kitchenToken = await loginAs("kitchen");
    managerToken = await loginAs("manager");
  }, 30000);

  beforeEach(async () => {
    await MenuItemModel.deleteMany({});
  });

  describe("GET /api/menu", () => {
    it("returns 401 when no token is provided", async () => {
      const res = await request(app).get("/api/menu");
      expect(res.status).toBe(401);
    });

    it("allows waiter, kitchen, and manager to list items and returns X-Total-Count header", async () => {
      await MenuItemModel.create([
        { name: "Pasta", category: "Mains", price: 12.5 },
        { name: "Salad", category: "Starters", price: 6.0 },
      ]);

      for (const token of [waiterToken, kitchenToken, managerToken]) {
        const res = await request(app)
          .get("/api/menu")
          .set("Authorization", `Bearer ${token}`);

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data).toHaveLength(2);
        expect(res.headers["x-total-count"]).toBe("2");
      }
    });

    it("supports filtering by category", async () => {
      await MenuItemModel.create([
        { name: "Pasta", category: "Mains", price: 12.5 },
        { name: "Salad", category: "Starters", price: 6.0 },
      ]);

      const res = await request(app)
        .get("/api/menu?category=Mains")
        .set("Authorization", `Bearer ${waiterToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].name).toBe("Pasta");
      expect(res.headers["x-total-count"]).toBe("1");
    });
  });

  describe("GET /api/menu/:id", () => {
    it("returns 200 with item details for valid ID", async () => {
      const item = await MenuItemModel.create({
        name: "Gelato",
        category: "Desserts",
        price: 4.0,
      });

      const res = await request(app)
        .get(`/api/menu/${item._id}`)
        .set("Authorization", `Bearer ${waiterToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe("Gelato");
    });

    it("returns 404 for non-existent ObjectId", async () => {
      const nonExistentId = new mongoose.Types.ObjectId();
      const res = await request(app)
        .get(`/api/menu/${nonExistentId}`)
        .set("Authorization", `Bearer ${waiterToken}`);

      expect(res.status).toBe(404);
    });

    it("returns 404 for malformed ID string", async () => {
      const res = await request(app)
        .get("/api/menu/invalid-id")
        .set("Authorization", `Bearer ${waiterToken}`);

      expect(res.status).toBe(404);
    });
  });

  describe("POST /api/menu", () => {
    it("returns 403 when waiter tries to create a menu item", async () => {
      const res = await request(app)
        .post("/api/menu")
        .set("Authorization", `Bearer ${waiterToken}`)
        .send({ name: "Burger", category: "Mains", price: 10 });

      expect(res.status).toBe(403);
    });

    it("returns 403 when kitchen tries to create a menu item", async () => {
      const res = await request(app)
        .post("/api/menu")
        .set("Authorization", `Bearer ${kitchenToken}`)
        .send({ name: "Burger", category: "Mains", price: 10 });

      expect(res.status).toBe(403);
    });

    it("returns 201 when manager creates a valid menu item", async () => {
      const res = await request(app)
        .post("/api/menu")
        .set("Authorization", `Bearer ${managerToken}`)
        .send({ name: "Burger", category: "Mains", price: 10.5, available: true });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe("Burger");
      expect(res.body.data.price).toBe(10.5);

      const inDb = await MenuItemModel.findOne({ name: "Burger" });
      expect(inDb).not.toBeNull();
    });

    it("returns 422 when price is negative or missing required fields", async () => {
      const res = await request(app)
        .post("/api/menu")
        .set("Authorization", `Bearer ${managerToken}`)
        .send({ name: "Burger", category: "Mains", price: -5 });

      expect(res.status).toBe(422);
    });
  });

  describe("PATCH /api/menu/:id", () => {
    it("returns 403 when waiter or kitchen tries to update a menu item", async () => {
      const item = await MenuItemModel.create({ name: "Tea", category: "Drinks", price: 2.0 });

      const resWaiter = await request(app)
        .patch(`/api/menu/${item._id}`)
        .set("Authorization", `Bearer ${waiterToken}`)
        .send({ price: 3.0 });
      expect(resWaiter.status).toBe(403);

      const resKitchen = await request(app)
        .patch(`/api/menu/${item._id}`)
        .set("Authorization", `Bearer ${kitchenToken}`)
        .send({ price: 3.0 });
      expect(resKitchen.status).toBe(403);
    });

    it("returns 200 when manager updates a menu item", async () => {
      const item = await MenuItemModel.create({ name: "Tea", category: "Drinks", price: 2.0 });

      const res = await request(app)
        .patch(`/api/menu/${item._id}`)
        .set("Authorization", `Bearer ${managerToken}`)
        .send({ price: 2.5, available: false });

      expect(res.status).toBe(200);
      expect(res.body.data.price).toBe(2.5);
      expect(res.body.data.available).toBe(false);
    });

    it("returns 404 for non-existent item", async () => {
      const nonExistentId = new mongoose.Types.ObjectId();
      const res = await request(app)
        .patch(`/api/menu/${nonExistentId}`)
        .set("Authorization", `Bearer ${managerToken}`)
        .send({ price: 5.0 });

      expect(res.status).toBe(404);
    });
  });

  describe("DELETE /api/menu/:id", () => {
    it("returns 403 when non-manager tries to delete a menu item", async () => {
      const item = await MenuItemModel.create({ name: "Coffee", category: "Drinks", price: 3.0 });

      const res = await request(app)
        .delete(`/api/menu/${item._id}`)
        .set("Authorization", `Bearer ${waiterToken}`);

      expect(res.status).toBe(403);
    });

    it("returns 204 when manager deletes a menu item", async () => {
      const item = await MenuItemModel.create({ name: "Coffee", category: "Drinks", price: 3.0 });

      const res = await request(app)
        .delete(`/api/menu/${item._id}`)
        .set("Authorization", `Bearer ${managerToken}`);

      expect(res.status).toBe(204);

      const inDb = await MenuItemModel.findById(item._id);
      expect(inDb).toBeNull();
    });

    it("returns 404 when deleting a non-existent item", async () => {
      const nonExistentId = new mongoose.Types.ObjectId();
      const res = await request(app)
        .delete(`/api/menu/${nonExistentId}`)
        .set("Authorization", `Bearer ${managerToken}`);

      expect(res.status).toBe(404);
    });
  });
});

// Business rules for the menu. No req, no res.
// Full CRUD on MenuItem.

import mongoose from "mongoose";
import { MenuItemModel } from "../models/menuItem.model";
import type { CreateMenuItemBody, UpdateMenuItemBody } from "../../../shared/types";
import { NotFoundError, ValidationError } from "../../../shared/types";

// NOTE: price changes here snapshot into ORDER unitPrice at insert time.
// See DESIGN.md for why populate() alone is the wrong tool for totals.

const isString = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;

export interface MenuFilter {
  category?: string;
  available?: boolean;
}

export async function list(filter?: MenuFilter) {
  const query: Record<string, unknown> = {};

  if (filter?.category && typeof filter.category === "string") {
    query.category = filter.category.trim();
  }

  if (typeof filter?.available === "boolean") {
    query.available = filter.available;
  }

  return MenuItemModel.find(query).sort({ category: 1, name: 1 });
}

export async function getById(id: string) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new NotFoundError("MenuItem");
  }

  const item = await MenuItemModel.findById(id);
  if (!item) {
    throw new NotFoundError("MenuItem");
  }

  return item;
}

export async function create(data: CreateMenuItemBody) {
  if (!isString(data.name) || !isString(data.category)) {
    throw new ValidationError("Name and category are required strings");
  }

  if (typeof data.price !== "number" || isNaN(data.price) || data.price < 0) {
    throw new ValidationError("Price must be a non-negative number");
  }

  const item = new MenuItemModel({
    name: data.name.trim(),
    category: data.category.trim(),
    price: data.price,
    available: typeof data.available === "boolean" ? data.available : true,
  });

  await item.save();
  return item;
}

export async function update(id: string, data: UpdateMenuItemBody) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new NotFoundError("MenuItem");
  }

  const updates: Record<string, unknown> = {};

  if (data.name !== undefined) {
    if (!isString(data.name)) throw new ValidationError("Name must be a non-empty string");
    updates.name = data.name.trim();
  }

  if (data.category !== undefined) {
    if (!isString(data.category)) throw new ValidationError("Category must be a non-empty string");
    updates.category = data.category.trim();
  }

  if (data.price !== undefined) {
    if (typeof data.price !== "number" || isNaN(data.price) || data.price < 0) {
      throw new ValidationError("Price must be a non-negative number");
    }
    updates.price = data.price;
  }

  if (data.available !== undefined) {
    if (typeof data.available !== "boolean") {
      throw new ValidationError("Available must be a boolean");
    }
    updates.available = data.available;
  }

  const updated = await MenuItemModel.findByIdAndUpdate(
    id,
    { $set: updates },
    { new: true, runValidators: true },
  );

  if (!updated) {
    throw new NotFoundError("MenuItem");
  }

  return updated;
}

export async function remove(id: string) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new NotFoundError("MenuItem");
  }

  const deleted = await MenuItemModel.findByIdAndDelete(id);
  if (!deleted) {
    throw new NotFoundError("MenuItem");
  }
}

import { Request, Response, NextFunction } from "express";
import * as menuService from "../services/menu.service";

export const list = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const category = typeof req.query.category === "string" ? req.query.category : undefined;
    const available =
      req.query.available === "true"
        ? true
        : req.query.available === "false"
          ? false
          : undefined;

    const items = await menuService.list({ category, available });
    res.setHeader("X-Total-Count", items.length.toString());
    res.json({ success: true, data: items });
  } catch (err) {
    next(err);
  }
};

export const getById = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const item = await menuService.getById(req.params.id);
    res.json({ success: true, data: item });
  } catch (err) {
    next(err);
  }
};

export const create = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { name, category, price, available } = req.body;
    const item = await menuService.create({ name, category, price, available });
    res.status(201).json({ success: true, data: item });
  } catch (err) {
    next(err);
  }
};

export const update = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { name, category, price, available } = req.body;
    const item = await menuService.update(req.params.id, { name, category, price, available });
    res.json({ success: true, data: item });
  } catch (err) {
    next(err);
  }
};

export const remove = async (req: Request, res: Response, next: NextFunction) => {
  try {
    await menuService.remove(req.params.id);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
};

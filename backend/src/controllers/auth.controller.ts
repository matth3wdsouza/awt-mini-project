import { Request, Response, NextFunction } from "express";

// Controllers: parse req, call a SERVICE, send the response.
// They must NEVER build a raw Mongoose query inline.

// TODO: register / login / refresh / logout / me / changePassword
// Each handler: validate input -> call auth.service -> shape response.

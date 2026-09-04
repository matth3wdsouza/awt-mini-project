import { Request, Response, NextFunction } from "express";

// TODO: order endpoints -> delegate to order.service.
//   create (POST /, 201)
//   list   (GET /?status=preparing) — kitchen board feed
//   getById(GET /:id)
//   addItem   (POST /:id/items)
//   updateItem(PATCH /:id/items/:itemId)
//   removeItem(DELETE /:id/items/:itemId, 204)
//   advanceStatus(PATCH /:id/status) — state machine
//   endOfDayReport (GET /report) — event-loop evidence
// Field-level authorization is applied in the SERVICE, not here.

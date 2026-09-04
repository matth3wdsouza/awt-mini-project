import { Request, Response, NextFunction } from "express";

// TODO (per project): "is this row yours?" — the IDOR guard, wired at the
// route level (Member 3) and applied BEFORE field-level rules in order.service.
// For this project: waiters may read/modify open orders. Decide
// whether cross-waiter access is allowed (see DESIGN.md) and
// enforce the decision here with 403.
export const ownership =
  (_req: Request, _res: Response, next: NextFunction) => {
    next();
  };

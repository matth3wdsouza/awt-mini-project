// Business rules for orders. No req, no res. This is where the
// hard-core logic will live: the state machine and the field-level
// whitelist are both service-layer artefacts (single source of truth).

import { OrderStatus } from "../../../shared/types";

// The transition table lives HERE, in one place, and nowhere else.
// Illegal transitions are rejected (409) by functions that consult it.
export const VALID_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  placed: ["preparing"],
  preparing: ["served"],
  served: ["paid"],
  paid: [],
};

// TODO:
//   create()          - snapshot unitPrice from menu at insert time
//   list()            - kitchen board feed, filter by status
//   getById()
//   addItem()         - subdocument CRUD: push embedded item
//   updateItem()      - two strategies: doc.items.id().save() vs $ operator
//   removeItem()      - pull embedded item
//   advanceStatus()   - consult VALID_TRANSITIONS, record who+when,
//                       reject illegal with 409; whitelist per role
//   endOfDayReport()  - sync loop vs async pipeline (event-loop evidence)

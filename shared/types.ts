// ─── Roles ───────────────────────────────────────────────
export type Role = "waiter" | "kitchen" | "manager";

// ─── Order Status Machine ────────────────────────────────
export type OrderStatus = "placed" | "preparing" | "served" | "paid";

// ─── Domain Models (document shape, not Mongoose) ────────
export interface MenuItemDoc {
  _id: string;
  name: string;
  category: string;
  price: number;
  available: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface OrderItemEmbed {
  _id: string;
  menuItem: string; // ObjectId ref
  nameSnapshot: string;
  unitPrice: number;
  quantity: number;
  notes?: string;
  // Manager discount override audit (DESIGN.md §2): every unitPrice change.
  priceOverrides?: { at: string; by: string; from: number; to: number }[];
}

export interface OrderDoc {
  _id: string;
  createdBy: string;
  createdByEmail?: string; // present when the waiter ref is populated (reads)
  tableNumber: number;
  status: OrderStatus;
  items: OrderItemEmbed[];
  placedAt: string;
  statusHistory: { status: OrderStatus; at: string; by: string }[];
  createdAt: string;
  updatedAt: string;
  total: number; // virtual, computed
}

export interface UserDoc {
  _id: string;
  email: string;
  role: Role;
  isActive: boolean;
  lastLoginAt?: string;
  refreshTokenVersion: number;
  createdAt: string;
  updatedAt: string;
}

// ─── API request / response shapes ───────────────────────

/** Generic envelope so every response has a consistent shape */
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

// ─── Auth ────────────────────────────────────────────────
export interface RegisterBody {
  email: string;
  password: string;
  role: Role;
}

export interface LoginBody {
  email: string;
  password: string;
}

export interface AuthResponse {
  accessToken: string;
  user: Omit<UserDoc, "refreshTokenVersion">;
}

export interface ChangePasswordBody {
  currentPassword: string;
  newPassword: string;
}

// ─── Menu ────────────────────────────────────────────────
export interface CreateMenuItemBody {
  name: string;
  category: string;
  price: number;
  available?: boolean;
}

export type UpdateMenuItemBody = Partial<CreateMenuItemBody>;

// ─── Orders ──────────────────────────────────────────────
export interface CreateOrderBody {
  tableNumber: number;
  items: {
    menuItem: string;
    quantity: number;
    notes?: string;
  }[];
}

export interface AddOrderItemBody {
  menuItem: string;
  quantity: number;
  notes?: string;
}

export interface UpdateOrderItemBody {
  quantity?: number;
  notes?: string;
  unitPrice?: number; // manager-only (brief §6: manager may apply discounts)
}

export interface UpdateOrderStatusBody {
  status: OrderStatus;
}

// ─── Query params ────────────────────────────────────────
export interface OrdersQuery {
  status?: OrderStatus;
}

// ─── Class hierarchy (requirement #5: inheritance) ───────
export class AppError extends Error {
  constructor(
    message: string,
    public statusCode: number,
    public code?: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export class NotFoundError extends AppError {
  constructor(resource: string) {
    super(`${resource} not found`, 404, "NOT_FOUND");
    this.name = "NotFoundError";
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "Forbidden") {
    super(message, 403, "FORBIDDEN");
    this.name = "ForbiddenError";
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super(message, 409, "CONFLICT");
    this.name = "ConflictError";
  }
}

export class ValidationError extends AppError {
  constructor(message: string) {
    super(message, 422, "VALIDATION_ERROR");
    this.name = "ValidationError";
  }
}

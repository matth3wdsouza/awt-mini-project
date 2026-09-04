import mongoose, { Schema, InferSchemaType } from "mongoose";

// Referenced and shared by orders. Managers CRUD this.
const menuItemSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    category: {
      type: String,
      required: true,
      trim: true,
    },
    price: {
      type: Number,
      required: true,
      min: [0, "Price cannot be negative"],
    },
    available: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  },
);

export type MenuItem = InferSchemaType<typeof menuItemSchema>;

export const MenuItemModel = mongoose.model("MenuItem", menuItemSchema);

import mongoose, { Schema, InferSchemaType } from "mongoose";

// Field-level roles for this project.
// No Express imports, no status codes — models know nothing of HTTP.
const userSchema = new Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      match: [/^\S+@\S+\.\S+$/, "Invalid email address"],
    },
    passwordHash: {
      type: String,
      required: true,
      select: false, // never leaks by accident
    },
    role: {
      type: String,
      enum: ["waiter", "kitchen", "manager"],
      required: true,
    },
    refreshTokenVersion: {
      type: Number,
      default: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

// TODO: pre('save') hook — hash passwordHash with bcrypt cost 12,
// guarded by isModified so we never re-hash a hash. A controller
// doing this hashing would be a layering violation.
userSchema.pre("save", function (next) {
  void this;
  next();
});

// TODO: override toJSON to strip passwordHash — defence in depth
// even if some future query forgets select: false.

export type User = InferSchemaType<typeof userSchema>;

export const UserModel = mongoose.model("User", userSchema);

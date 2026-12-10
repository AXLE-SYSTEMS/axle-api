import { Schema, model, type Model } from "mongoose";
import {
  AdminRoleEnum,
  deleteFields,
  SENSITIVE_ADMIN_FIELDS,
  TwoFactorTypeEnum,
  type IAdmin,
} from "../common";

const TwoFASchema = new Schema(
  {
    type: {
      type: String,
      enum: Object.values(TwoFactorTypeEnum),
      default: TwoFactorTypeEnum.APP,
    },
    // Encrypted with encryptData; set at login until 2FA is activated
    secret: { type: String, select: false },
    active: { type: Boolean, default: false },
    verificationTime: { type: Date, select: false },
  },
  { _id: false },
);

const AdminSchema = new Schema<IAdmin>(
  {
    firstName: { type: String, required: true, trim: true, lowercase: true },
    lastName: { type: String, required: true, trim: true, lowercase: true },
    role: {
      type: String,
      enum: Object.values(AdminRoleEnum),
      required: true,
    },
    permission: { type: [String], default: [] },
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    phone: { type: String, required: true, unique: true, trim: true },
    // Null until the invite is accepted via /auth/onboarding/complete
    password: { type: String, select: false, default: null },
    jti: { type: String, select: false },
    twoFA: { type: TwoFASchema, default: {} },
    lastLogin: { type: Date },
    invitation: {
      code: { type: String, unique: true, select: false, required: true },
      accepted: { type: Boolean, default: false },
    },
    isDeleted: { type: Boolean, default: false, select: false },
  },
  { timestamps: true },
);

// authGuard loads every hidden field (password, jti, 2FA secret...), so strip
// them whenever an admin document is serialized, e.g. by GET /me.
const hideSensitiveFields = (_doc: unknown, ret: Record<string, any>) => {
  delete ret.__v;
  return deleteFields(ret, SENSITIVE_ADMIN_FIELDS);
};

AdminSchema.set("toJSON", { transform: hideSensitiveFields });
AdminSchema.set("toObject", { transform: hideSensitiveFields });

export const Admin: Model<IAdmin> = model<IAdmin>("Admin", AdminSchema);

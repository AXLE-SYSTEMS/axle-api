import { Schema, model, type Model } from "mongoose";
import {
  AdminPermissionEnum,
  AdminPermissionGroupEnum,
  type IPermission,
} from "../common";

const PermissionSchema = new Schema<IPermission>(
  {
    name: {
      type: String,
      enum: Object.values(AdminPermissionEnum),
      required: true,
      unique: true,
      trim: true,
    },
    description: { type: String, required: true, trim: true },
    group: { type: String, enum: Object.values(AdminPermissionGroupEnum) },
    // Dashboard hints: preselected for new invites / hidden from the picker
    default: { type: Boolean, default: false },
    unassignable: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export const Permission: Model<IPermission> = model<IPermission>(
  "Permission",
  PermissionSchema,
);

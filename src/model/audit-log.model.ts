import { Schema, model, type Model } from "mongoose";
import { HttpMethod, type AccessTypeEnum, type IAuditLog } from "../common";

const AuditLogSchema = new Schema<IAuditLog>(
  {
    // Literals, not Object.values(AccessTypeEnum): that enum lives in a module
    // that imports the models, so it may not be initialised yet at load time.
    actorType: {
      type: String,
      enum: ["USER", "ADMIN"] as AccessTypeEnum[],
      required: true,
      default: "ADMIN" as AccessTypeEnum,
    },
    admin: { type: Schema.Types.ObjectId, ref: "Admin" },
    user: { type: Schema.Types.ObjectId, ref: "User" },
    action: { type: String, enum: Object.values(HttpMethod), required: true },
    resourceType: { type: String, required: true },
    requestPayload: { type: Schema.Types.Mixed },
    responsePayload: { type: Schema.Types.Mixed },
    description: { type: String, required: true },
    url: { type: String, required: true },
  },
  { timestamps: true },
);

export const AuditLog: Model<IAuditLog> = model<IAuditLog>(
  "AuditLog",
  AuditLogSchema,
);

import type { Document, Types } from "mongoose";
import type { AdminRoleEnum, HttpMethod, TwoFactorTypeEnum } from "../enum";
import type { AccessTypeEnum } from "./collection.interface";

export interface ITwoFA {
  type: TwoFactorTypeEnum;
  // Encrypted TOTP secret (select: false)
  secret?: string;
  active: boolean;
  // Last successful verification (select: false)
  verificationTime?: Date;
}

export interface IAdmin extends Document {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  password: string | null;
  role: AdminRoleEnum;
  permission: string[];
  jti: string;
  twoFA: ITwoFA;
  lastLogin?: Date;
  isDeleted: boolean;
  invitation: {
    code: string;
    accepted: boolean;
  };
  createdAt: Date;
  updatedAt: Date;
}

// Cached under `ONBOARDING:<token>` when an admin is invited
export interface IOnboardUser {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  role: AdminRoleEnum;
  permission: string[];
  accessType: AccessTypeEnum;
}

export interface IAuditLog extends Document {
  actorType: AccessTypeEnum;
  admin?: Types.ObjectId | IAdmin;
  user?: Types.ObjectId;
  action: HttpMethod;
  resourceType: string;
  requestPayload?: Record<string, unknown>;
  responsePayload?: Record<string, unknown>;
  description: string;
  url: string;
  createdAt: Date;
}

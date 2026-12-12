import type { Document } from "mongoose";
import type { AdminPermissionEnum, AdminPermissionGroupEnum } from "../enum";

// An entry in the permission catalog the admin dashboard shows when assigning
// permissions. Enforcement uses AdminPermissionEnum (see permissionGuard).
export interface IPermission extends Document {
  name: AdminPermissionEnum;
  description: string;
  group: AdminPermissionGroupEnum;
  default?: boolean;
  unassignable?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

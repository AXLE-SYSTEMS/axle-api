import { AdminRoleEnum, AppError, type AdminPermissionEnum } from "@/common";
import { catchAsync } from "./catch-async";

// Admin routes only: must run after authGuard(AccessTypeEnum.ADMIN).
// SUPER_ADMIN has every permission.
export const permissionGuard = (permission: AdminPermissionEnum) =>
  catchAsync(async (req, _res, next) => {
    const admin = req.admin;

    if (admin?.role === AdminRoleEnum.SUPER_ADMIN) {
      return next();
    }

    if (!admin?.permission?.includes(permission)) {
      throw new AppError(
        "You do not have permission to access this route.",
        403,
      );
    }

    next();
  });

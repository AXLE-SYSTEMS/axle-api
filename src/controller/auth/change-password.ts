import {
  AccessTypeEnum,
  AppError,
  changePasswordSchema,
  compareHash,
  createHash,
  getModel,
  HttpMethod,
  sendResponse,
  validateRequestPayload,
} from "@/common";
import { catchAsync } from "@/middleware";
import { AuditLog } from "@/model";

// Admins only: customers use a passcode (./change-passcode.ts)
export const changePassword = (accessType: AccessTypeEnum.ADMIN) =>
  catchAsync(async (req, res) => {
    const { password, oldPassword } = await validateRequestPayload(
      req.body,
      changePasswordSchema,
    );

    // authGuard loads hidden fields, so the password hash is present
    const admin = req.admin;
    if (!admin) {
      throw new AppError("User not found", 401);
    }

    if (!admin.password || !(await compareHash(oldPassword, admin.password))) {
      throw new AppError(
        "Nope! That is not your current password. Try again!",
        400,
      );
    }

    if (oldPassword === password) {
      throw new AppError("No repeats! Choose a different password.");
    }

    await getModel(accessType).findByIdAndUpdate(admin._id, {
      password: await createHash(password),
    });

    await AuditLog.create({
      admin: admin._id,
      action: HttpMethod.PATCH,
      resourceType: "Admin",
      description: `Admin ${admin.email} changed password`,
      url: req.originalUrl,
    });

    sendResponse(res, 200, "You're good to go! Password updated.");
  });

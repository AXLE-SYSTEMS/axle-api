import {
  AccessTypeEnum,
  AppError,
  createHash,
  deleteCache,
  getCache,
  getModel,
  HttpMethod,
  resetPasswordSchema,
  sendResponse,
  validateRequestPayload,
  type IOtpFinalizer,
} from "@/common";
import { catchAsync } from "@/middleware";
import { AuditLog } from "@/model";

// Unauthenticated password recovery for admins, finalized with an OTP finalizer
// from /otp/verify. Customers reset a passcode instead (./reset-passcode.ts).
export const resetPassword = (accessType: AccessTypeEnum.ADMIN) =>
  catchAsync(async (req, res) => {
    const { finalizer, context, password } = await validateRequestPayload(
      req.body,
      resetPasswordSchema,
    );

    // Finalizer proves the caller verified an OTP for this email recently
    const checkFinalizer = await getCache<IOtpFinalizer>(finalizer);
    await deleteCache(finalizer);

    if (!checkFinalizer || checkFinalizer.context !== context) {
      throw new AppError("Too slow! Password change expired. Try again!", 400);
    }

    const hashPassword = await createHash(password);

    const updatedAdmin = await getModel(accessType).findOneAndUpdate(
      { email: checkFinalizer.email },
      { password: hashPassword },
    );

    if (!updatedAdmin) {
      throw new AppError("Password update failed, Kindly contact support");
    }

    // Public route: there is no req.user, so attribute the log to the account
    await AuditLog.create({
      actorType: AccessTypeEnum.ADMIN,
      admin: updatedAdmin._id,
      action: HttpMethod.POST,
      resourceType: "Admin",
      description: `Admin ${checkFinalizer.email} password reset`,
      url: req.originalUrl,
    });

    sendResponse(res, 200, "Done! Your password is now fresh and secure");
  });

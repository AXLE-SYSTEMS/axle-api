import {
  AccessTypeEnum,
  AppError,
  clearToken,
  decryptData,
  getModel,
  sendResponse,
  validateRequestPayload,
  validateTotpCode,
  verify2faSchema,
} from "@/common";
import {
  assertAuthNotLocked,
  catchAsync,
  clearAuthAttempts,
  RateScope,
  recordAuthFailure,
  touchAdminSession,
  TWO_FA_MAX_ATTEMPTS,
} from "@/middleware";
import { differenceInMinutes, isAfter } from "date-fns";

// Minutes after login an admin has to complete 2FA before the session is dropped
const LOGIN_VERIFY_WINDOW_MINUTES = 5;

// Verifies the admin's authenticator code. Required after every login (the
// first success also activates 2FA) and again after 30 minutes idle.
export const verify2fa = (accessType: AccessTypeEnum.ADMIN) =>
  catchAsync(async (req, res) => {
    const { token } = await validateRequestPayload(req.body, verify2faSchema);

    const admin = req.admin;
    if (!admin) {
      throw new AppError("User not found", 401);
    }

    const adminId = String(admin._id);
    const { secret, active, verificationTime } = admin.twoFA ?? {};

    // Logged in but never verified: only allow a short window to do so
    const verifiedSinceLogin =
      !!verificationTime &&
      !!admin.lastLogin &&
      isAfter(verificationTime, admin.lastLogin);

    if (
      !verifiedSinceLogin &&
      (!admin.lastLogin ||
        differenceInMinutes(new Date(), admin.lastLogin) >
          LOGIN_VERIFY_WINDOW_MINUTES)
    ) {
      clearToken(req, res, accessType);
      await getModel(accessType).findByIdAndUpdate(admin._id, { jti: "" });
      throw new AppError("Session expired. Please log in again.", 401);
    }

    if (!secret) {
      throw new AppError(
        active ? "Contact support to enable 2FA" : "Log in again to set up 2FA",
      );
    }

    await assertAuthNotLocked(RateScope.TWO_FA, adminId, TWO_FA_MAX_ATTEMPTS);

    if (!validateTotpCode(decryptData(secret), token)) {
      await recordAuthFailure({ scope: RateScope.TWO_FA, email: adminId });
      throw new AppError("Invalid verification code");
    }

    await clearAuthAttempts(RateScope.TWO_FA, adminId);

    // Default projections hide the secret and other sensitive fields
    const updatedAdmin = await getModel(accessType).findByIdAndUpdate(
      admin._id,
      {
        $set: {
          "twoFA.verificationTime": new Date(),
          ...(!active && { "twoFA.active": true }),
        },
      },
      { new: true },
    );

    if (!updatedAdmin) {
      throw new AppError("User not found", 401);
    }

    await touchAdminSession(admin._id);

    sendResponse(res, 200, "2FA verification successful", updatedAdmin.toObject());
  });

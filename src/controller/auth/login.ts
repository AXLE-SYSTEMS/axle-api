import {
  AccessTypeEnum,
  AccountStatusEnum,
  AppError,
  checkOnboarding,
  compareHash,
  getModel,
  loginSchema,
  sendResponse,
  tokenPair,
  validateRequestPayload,
} from "@/common";
import { catchAsync } from "@/middleware";

// Passcode login for customers. Admins use password login (./admin-login.ts).
export const login = (accessType: AccessTypeEnum.USER) =>
  catchAsync(async (req, res) => {
    const {
      email,
      passcode: rawPasscode,
      messageToken,
    } = await validateRequestPayload(
      req.body,
      loginSchema,
    );

    const user = await getModel(accessType)
      .findOne({ email })
      .select("+passcode +pin");

    // Same error for unknown email and wrong passcode so the response
    // doesn't reveal which accounts exist
    if (!user || !(await compareHash(rawPasscode, user.passcode))) {
      throw new AppError("Invalid email or passcode", 401);
    }

    // Checked after the passcode so these don't reveal which accounts exist
    if (user.isDeleted) {
      throw new AppError("Account deactivated. Please contact support", 401);
    }
    if (user.status === AccountStatusEnum.SUSPENDED) {
      throw new AppError("Your account has been suspended. Contact Support", 401);
    }

    const jti = await tokenPair(req, res, { id: String(user._id) }, accessType);

    await getModel(accessType).findByIdAndUpdate(user._id, {
      jti,
      ...(messageToken && { messageToken }),
    });

    // A push token belongs to one device: take it off any account that last
    // signed in there, so that account's alerts don't reach this user.
    if (messageToken) {
      await getModel(accessType).updateMany(
        { messageToken, _id: { $ne: user._id } },
        { $unset: { messageToken: 1 } },
      );
    }

    // Pending onboarding steps (e.g. PIN) — read off the live doc before
    // toObject() strips `pin`. The client uses this to route the user.
    const onboarding = checkOnboarding(user);

    sendResponse(res, 200, "Welcome back!", {
      ...user.toObject(),
      ...(onboarding.length > 0 && { onboarding }),
    });
  });

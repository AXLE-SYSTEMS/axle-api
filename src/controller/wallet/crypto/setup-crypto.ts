import {
  AppError,
  cryptoServiceCheck,
  cryptoSetupParamSchema,
  deleteFields,
  encryptQuidaxEmail,
  FiatCurrencyEnum,
  sendResponse,
  SENSITIVE_USER_FIELDS,
  validateRequestPayload,
  VendorEnum,
} from "@/common";
import { catchAsync } from "@/middleware";
import { User } from "@/model";
import { quidaxSubAccount } from "@/provider";

// Creates the user's Quidax sub-account (once). Every crypto action — deposit
// address, swap, withdrawal — needs it. NGN is accepted too, because an
// NGN -> crypto swap needs the sub-account but no crypto wallet.
export const setupCrypto = catchAsync(async (req, res) => {
  const user = req.user;
  if (!user) throw new AppError("User not found");

  const { currency } = await validateRequestPayload(
    req.params,
    cryptoSetupParamSchema,
  );

  const service = await cryptoServiceCheck(currency, "deposit");

  if (!service && currency !== FiatCurrencyEnum.NGN) {
    throw new AppError("Service not available");
  }

  const provider =
    currency === FiatCurrencyEnum.NGN ? VendorEnum.QUIDAX : service?.name;

  if (provider !== VendorEnum.QUIDAX) {
    throw new AppError("Provider not supported");
  }

  // Already set up
  if (user.identifier?.quidax) {
    return sendResponse(
      res,
      200,
      "Crypto account created.",
      deleteFields(user, SENSITIVE_USER_FIELDS),
    );
  }

  const { data, error } = await quidaxSubAccount({
    email: encryptQuidaxEmail(user.email),
    first_name: user.kyc?.bvn?.details?.firstName ??  user.kyc?.nin?.details?.firstName ??  user.kyc?.passport?.details?.firstName ?? user.firstName,
    last_name: user.kyc?.bvn?.details?.lastName ??  user.kyc?.nin?.details?.lastName ??  user.kyc?.passport?.details?.lastName ?? user.lastName,
  });

  if (error || !data) {
    throw new AppError(
      "Failed to create crypto account. Contact support using in-app chat to resolve this issue.",
      400,
    );
  }

  // Only set it if nobody else did while we were calling Quidax
  const updatedUser =
    (await User.findOneAndUpdate(
      { _id: user._id, "identifier.quidax": { $exists: false } },
      { $set: { "identifier.quidax": data } },
      { new: true },
    )) ?? (await User.findById(user._id));

  if (!updatedUser) throw new AppError("Unable to update user");

  return sendResponse(
    res,
    200,
    "Crypto account created.",
    deleteFields(updatedUser, SENSITIVE_USER_FIELDS),
  );
});

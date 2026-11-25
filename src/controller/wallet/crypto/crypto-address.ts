import {
  AppError,
  cryptoParamSchema,
  cryptoServiceCheck,
  deleteFields,
  saveCryptoAccount,
  sendResponse,
  SENSITIVE_USER_FIELDS,
  validateRequestPayload,
  VendorEnum,
} from "@/common";
import { catchAsync } from "@/middleware";
import { User } from "@/model";
import { quidaxFetchPaymentAddress } from "@/provider";

// Fetches the user's deposit address on the wallet's default network, saves it
// on the wallet, and returns the updated user.
export const cryptoAddress = catchAsync(async (req, res) => {
  const { currency } = await validateRequestPayload(
    req.params,
    cryptoParamSchema,
  );

  const user = req.user;
  if (!user) throw new AppError("User not found");

  const service = await cryptoServiceCheck(currency, "deposit");

  if (!service) throw new AppError("Service not available");

  const providerId = user.identifier?.quidax;

  if (!providerId) {
    throw new AppError(
      "Crypto account not set up. Please set up your crypto wallet first.",
    );
  }

  let response = null;

  if (service.name === VendorEnum.QUIDAX) {
    response = await quidaxFetchPaymentAddress(
      providerId,
      currency.toLowerCase(),
    );
  }

  if (!response) {
    throw new AppError("Unable to fetch crypto address at this time");
  }

  const { data, error } = response;

  if (error || !data) throw new AppError("Failed to fetch crypto address");

  const updatedUser =
    (await saveCryptoAccount(user._id, currency, {
      address: data.address,
      network: data.network,
      provider: VendorEnum.QUIDAX,
    })) ?? (await User.findById(user._id));

  if (!updatedUser) throw new AppError("Provider not supported");

  return sendResponse(
    res,
    200,
    "Crypto address fetched",
    deleteFields(updatedUser, SENSITIVE_USER_FIELDS),
  );
});

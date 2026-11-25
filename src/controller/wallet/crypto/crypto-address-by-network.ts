import {
  AppError,
  cryptoNetworkParamSchema,
  cryptoServiceCheck,
  saveCryptoAccount,
  sendResponse,
  validateRequestPayload,
  VendorEnum,
} from "@/common";
import { catchAsync } from "@/middleware";
import { quidaxCreatePaymentAddress } from "@/provider";

// Creates (or returns) a deposit address on a specific network. Unlike
// cryptoAddress, which uses the wallet's default network.
export const cryptoAddressByNetwork = catchAsync(async (req, res) => {
  const { currency, network } = await validateRequestPayload(
    req.params,
    cryptoNetworkParamSchema,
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
    response = await quidaxCreatePaymentAddress(
      providerId,
      currency.toLowerCase(),
      network,
    );
  }

  if (!response) {
    throw new AppError("Unable to fetch crypto address at this time");
  }

  const { data, error } = response;

  if (error || !data) throw new AppError("Failed to fetch crypto address");

  // Remember the address on the wallet (once per network)
  await saveCryptoAccount(user._id, currency, {
    address: data.address,
    network: data.network,
    provider: VendorEnum.QUIDAX,
  });

  return sendResponse(res, 200, "Crypto address fetched", {
    address: data.address,
    network: data.network,
  });
});

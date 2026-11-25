import {
  AppError,
  cryptoParamSchema,
  cryptoServiceCheck,
  sendResponse,
  validateRequestPayload,
  VendorEnum,
} from "@/common";
import { catchAsync } from "@/middleware";
import { getQuidaxWalletByCurrency } from "@/provider";

export const cryptoDepositNetworks = catchAsync(async (req, res) => {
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

  let networks: { id: string; name: string }[] = [];

  if (service.name === VendorEnum.QUIDAX) {
    const { data, error } = await getQuidaxWalletByCurrency(
      providerId,
      currency.toLowerCase(),
    );

    if (error || !data) {
      throw new AppError("Unable to fetch deposit networks at this time");
    }

    networks = (data.networks ?? [])
      .filter((network) => network.deposits_enabled)
      .map(({ id, name }) => ({ id, name }));
  }

  return sendResponse(res, 200, "Deposit networks fetched", networks);
});

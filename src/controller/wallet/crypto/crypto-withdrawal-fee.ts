import {
  AppError,
  bvnCheck,
  currencyPrecision,
  cryptoNetworkParamSchema,
  cryptoServiceCheck,
  markedUpGasFees,
  sendResponse,
  validateRequestPayload,
  VendorEnum,
  type IQuidaxWithdrawalFeeTier,
} from "@/common";
import { catchAsync } from "@/middleware";
import { quidaxGetWithdrawalFee } from "@/provider";

// Network fee (with axle's markup) for withdrawing a currency on a network
export const cryptoWithdrawalFee = catchAsync(async (req, res) => {
  const { currency, network } = await validateRequestPayload(
    req.params,
    cryptoNetworkParamSchema,
  );

  const user = req.user;
  if (!user) throw new AppError("User not found");

  bvnCheck(user);

  const service = await cryptoServiceCheck(currency, "withdraw");

  if (!service) throw new AppError("Service not available for this currency");

  let response = null;

  if (service.name === VendorEnum.QUIDAX) {
    response = await quidaxGetWithdrawalFee(currency.toLowerCase(), network);
  }

  if (!response) {
    throw new AppError("Unable to fetch withdrawal fee at this time");
  }

  const { data, error } = response;

  if (error || !data) throw new AppError("Failed to fetch withdrawal fee");

  // The markup is axle's own cut — it is never shown, only the final fee is
  const markedFee = markedUpGasFees(data, service.withdrawalFee);

  markedFee.fee =
    typeof markedFee.fee === "number"
      ? currencyPrecision(currency, markedFee.fee)
      : (markedFee.fee as IQuidaxWithdrawalFeeTier[]).map((tier) => ({
          ...tier,
          value: currencyPrecision(currency, tier.value),
        }));

  return sendResponse(res, 200, null, markedFee);
});

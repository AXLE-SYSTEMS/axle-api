import {
  AppError,
  cryptoServiceCheck,
  cryptoSwapSchema,
  FiatCurrencyEnum,
  QUIDAX_MAIN_ACCOUNT,
  rateTransformer,
  sendResponse,
  validateRequestPayload,
} from "@/common";
import { catchAsync } from "@/middleware";
import { quidaxInstantSwap } from "@/provider";

// Resolves the provider settings for both legs of a swap. NGN isn't a crypto
// settings entry, so an NGN -> crypto swap borrows the destination's rate.
export const resolveSwapServices = async (
  fromCurrency: string,
  toCurrency: string,
) => {
  const fromIsNgn = fromCurrency === FiatCurrencyEnum.NGN;
  const toIsNgn = toCurrency === FiatCurrencyEnum.NGN;

  const fromService = fromIsNgn
    ? null
    : await cryptoServiceCheck(fromCurrency, "swap");
  const toService = toIsNgn
    ? null
    : await cryptoServiceCheck(toCurrency, "swap");

  if (!fromIsNgn && !fromService) {
    throw new AppError("Service not available for fromCurrency");
  }

  if (!toIsNgn && !toService) {
    throw new AppError("Service not available for toCurrency");
  }

  // The crypto leg that is being sold sets the markup; when NGN is the source
  // the crypto being bought does.
  const rateService = fromIsNgn ? toService : fromService;

  if (!rateService) throw new AppError("Service not available for this swap pair");

  return { fromService, toService, rateService };
};

// Quote only — nothing is debited. cryptoConfirmSwap re-quotes and executes.
export const cryptoSwap = catchAsync(async (req, res) => {
  const user = req.user;
  if (!user) throw new AppError("User not found");

  const { fromCurrency, toCurrency, fromAmount } = await validateRequestPayload(
    req.body,
    cryptoSwapSchema,
  );

  if (fromCurrency === toCurrency) {
    throw new AppError("fromCurrency and toCurrency must be different.");
  }

  const { rateService } = await resolveSwapServices(fromCurrency, toCurrency);

  if (!user.identifier?.quidax) {
    throw new AppError(
      "Crypto account not set up. Please set up your crypto wallet first.",
    );
  }

  const response = await quidaxInstantSwap(QUIDAX_MAIN_ACCOUNT, {
    from_currency: fromCurrency.toLowerCase(),
    to_currency: toCurrency.toLowerCase(),
    from_amount: fromAmount,
  });

  if (response.error || !response.data) {
    if (response.error?.errorData?.data?.code === "E0107") {
      throw new AppError("Nahhh… that’s way too small. Increase the amount.");
    }
    throw new AppError("Failed to get swap quotation. Please try again.");
  }

  return sendResponse(
    res,
    200,
    "Crypto swap successful",
    rateTransformer(response.data, rateService.rate),
  );
});

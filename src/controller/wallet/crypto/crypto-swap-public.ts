import {
  AppError,
  cryptoSwapSchema,
  QUIDAX_MAIN_ACCOUNT,
  rateTransformer,
  sendResponse,
  validateRequestPayload,
} from "@/common";
import { catchAsync } from "@/middleware";
import { quidaxInstantSwap } from "@/provider";
import { resolveSwapServices } from "./crypto-swap";

// Public swap quote: no user, no authentication. NOT mounted on any router yet —
// axle has no public router. Put it behind a rate limiter when it is, since
// every call spends from Quidax's request budget.
export const cryptoSwapPublic = catchAsync(async (req, res) => {
  const { fromCurrency, toCurrency, fromAmount } = await validateRequestPayload(
    req.body,
    cryptoSwapSchema,
  );

  if (fromCurrency === toCurrency) {
    throw new AppError("fromCurrency and toCurrency must be different.");
  }

  const { rateService } = await resolveSwapServices(fromCurrency, toCurrency);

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

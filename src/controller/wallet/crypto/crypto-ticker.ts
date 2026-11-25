import {
  AppError,
  cryptoTickerParamSchema,
  sendResponse,
  validateRequestPayload,
} from "@/common";
import { catchAsync } from "@/middleware";
import { quidaxFetchMarketTicker } from "@/provider";

// Market price of a crypto currency in NGN, plus the % change since open
export const cryptoTicker = catchAsync(async (req, res) => {
  const { currency } = await validateRequestPayload(
    req.params,
    cryptoTickerParamSchema,
  );

  const market = `${currency.toLowerCase()}ngn`;

  const { data, error } = await quidaxFetchMarketTicker(market);

  if (error || !data?.[market]) {
    throw new AppError("Failed to fetch ticker data");
  }

  const entry = data[market];
  const last = Number(entry.ticker.last);
  const open = Number(entry.ticker.open);

  const priceChange = open === 0 ? 0 : ((last - open) / open) * 100;

  return sendResponse(res, 200, "Ticker fetched", {
    ...entry.ticker,
    priceChange,
  });
});

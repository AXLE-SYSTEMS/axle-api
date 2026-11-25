import { z } from "zod";
import { validationConstants } from "../constant";
import { CryptoCurrencyEnum, FiatCurrencyEnum } from "../enum";
import { CURRENCY_DECIMALS } from "../utils/crypto";

// Currencies a swap can start or end in: the NGN wallet plus the crypto wallets
const SWAP_CURRENCIES = [
  FiatCurrencyEnum.NGN,
  ...Object.values(CryptoCurrencyEnum),
] as const;

const truncateToDecimals = (value: number, decimals: number): number => {
  if (!Number.isFinite(value)) return value;

  const factor = 10 ** decimals;
  return Math.floor(value * factor) / factor;
};

const truncateStringToDecimals = (value: string, decimals: number): string => {
  if (!value.includes(".")) return value;

  const [whole = "0", frac = ""] = value.split(".");

  if (decimals === 0) return whole;
  if (frac.length <= decimals) return value;

  return `${whole}.${frac.slice(0, decimals)}`;
};

// Clients may send "usdt" or "USDT"
const upper = (value: unknown) =>
  typeof value === "string" ? value.trim().toUpperCase() : value;

const cryptoCurrency = z.preprocess(upper, z.enum(CryptoCurrencyEnum));
const swapCurrency = z.preprocess(upper, z.enum(SWAP_CURRENCIES));

const pinSchema = z
  .string()
  .trim()
  .length(4, "PIN must be exactly 4 digits")
  .regex(/^\d{4}$/, "PIN must contain only numbers");

const swapAmount = z
  .number()
  .positive(validationConstants.NUMBER_GREATER_THAN_ZERO)
  .max(Number.MAX_SAFE_INTEGER - 100_000_000, "From amount exceeds maximum limit.");

// Account setup also accepts NGN: an NGN -> crypto swap only needs the Quidax
// sub-account, not a crypto wallet address.
export const cryptoSetupParamSchema = z.object({
  currency: z.preprocess(upper, z.enum(SWAP_CURRENCIES)),
});

export const cryptoTickerParamSchema = z.object({
  currency: cryptoCurrency,
});

export const cryptoParamSchema = z.object({
  currency: cryptoCurrency,
});

export const cryptoNetworkParamSchema = z.object({
  currency: cryptoCurrency,
  network: z.string().trim().toLowerCase().min(1, "Network is required"),
});

const swapBase = z.object({
  fromCurrency: swapCurrency,
  toCurrency: swapCurrency,
  fromAmount: swapAmount,
});

const finishSwap = <T extends z.ZodTypeAny>(schema: T) =>
  schema
    .transform((data: any) => ({
      ...data,
      fromAmount: truncateToDecimals(
        data.fromAmount,
        CURRENCY_DECIMALS[data.fromCurrency as keyof typeof CURRENCY_DECIMALS],
      ),
    }))
    .refine((data: any) => data.fromAmount > 0, {
      path: ["fromAmount"],
      message: validationConstants.NUMBER_GREATER_THAN_ZERO,
    });

export const cryptoSwapSchema = finishSwap(swapBase) as unknown as z.ZodType<{
  fromCurrency: FiatCurrencyEnum.NGN | CryptoCurrencyEnum;
  toCurrency: FiatCurrencyEnum.NGN | CryptoCurrencyEnum;
  fromAmount: number;
}>;

export const cryptoConfirmSwapSchema = finishSwap(
  swapBase.extend({ pin: pinSchema }),
) as unknown as z.ZodType<{
  fromCurrency: FiatCurrencyEnum.NGN | CryptoCurrencyEnum;
  toCurrency: FiatCurrencyEnum.NGN | CryptoCurrencyEnum;
  fromAmount: number;
  pin: string;
}>;

export const cryptoWithdrawSchema = z
  .object({
    currency: cryptoCurrency,
    address: z.string().trim().min(1, "Address is required"),
    network: z.string().trim().toLowerCase().min(1, "Network is required"),
    amount: z
      .string()
      .trim()
      .min(1, "Amount is required")
      .regex(/^\d+(\.\d+)?$/, "Amount must be a valid number"),
    pin: pinSchema,
  })
  .transform((data) => ({
    ...data,
    amount: truncateStringToDecimals(data.amount, CURRENCY_DECIMALS[data.currency]),
  }))
  .refine((data) => Number(data.amount) > 0, {
    path: ["amount"],
    message: validationConstants.NUMBER_GREATER_THAN_ZERO,
  });

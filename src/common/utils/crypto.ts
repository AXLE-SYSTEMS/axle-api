import type { ClientSession } from "mongoose";
import { Settings, User, type IUserDocument } from "@/model";
import { cacheKey } from "../constant";
import { CryptoCurrencyEnum, FiatCurrencyEnum } from "../enum";
import type {
  AxleCoinService,
  IQuidaxPaymentAddressData,
  IQuidaxWithdrawalFeeData,
  IQuidaxWithdrawalFeeTier,
  ISettings,
  TCryptoWalletKey,
} from "../interface";
import AppError from "./app-error";
import { getCache } from "./cache";
import { axleCoinsFor } from "./checkers";
import { decryptData, encryptData } from "./encryption";
import { logger } from "./logger";
import { retrieveSettings } from "./settings";

// Currencies a swap can start or end in: the NGN wallet plus the crypto wallets
export type TSwapCurrency = FiatCurrencyEnum.NGN | CryptoCurrencyEnum;

// Max decimals each currency's provider accepts
export const CURRENCY_DECIMALS: Record<
  FiatCurrencyEnum | CryptoCurrencyEnum,
  number
> = {
  [FiatCurrencyEnum.NGN]: 2,
  [FiatCurrencyEnum.USD]: 2,
  [FiatCurrencyEnum.GBP]: 2,
  [FiatCurrencyEnum.EUR]: 2,
  [CryptoCurrencyEnum.USDT]: 6,
  [CryptoCurrencyEnum.USDC]: 6,
};

// Floors `amount` to the max decimals allowed for `currency`. Flooring (not
// rounding) means we never over-credit a user or over-collect from a wallet.
// Use it before stamping amounts onto txn.meta or sending them to the provider
// so the value already matches the precision the provider will accept.
export const currencyPrecision = (currency: string, amount: number): number => {
  if (!Number.isFinite(amount)) return amount;

  const decimals =
    CURRENCY_DECIMALS[
      currency.toUpperCase() as FiatCurrencyEnum | CryptoCurrencyEnum
    ] ?? 8;
  const factor = 10 ** decimals;

  return Math.floor(amount * factor) / factor;
};

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

const resolveCryptoService = (
  settings: ISettings,
  option: string,
  operation?: "deposit" | "withdraw" | "swap",
) => {
  const cryptoSettings = settings.crypto;

  if (!cryptoSettings?.enabled) return null;

  const cryptoOption = cryptoSettings.options?.[option.toLowerCase()];

  if (!cryptoOption?.enabled) return null;

  if (operation && !cryptoOption[operation]) return null;

  const providers = cryptoOption.providers;

  if (!providers) return null;

  const enabledProvider = Object.entries(providers).find(
    ([_, provider]) => provider?.enabled,
  );

  if (!enabledProvider) return null;

  return {
    name: enabledProvider[0],
    entityName: cryptoOption.name,
    ...enabledProvider[1],
  };
};

// Resolves the enabled provider for a crypto option (e.g. "usdt") and, when an
// operation is given, confirms that operation is switched on. Returns null when
// crypto, the option, the operation, or every provider is disabled.
export const cryptoServiceCheck = async (
  option: string,
  operation?: "deposit" | "withdraw" | "swap",
) => {
  const settings = await retrieveSettings(`${cacheKey.SETTINGS}:FULL`);

  if (!settings) {
    throw new AppError("Service not available");
  }

  return resolveCryptoService(settings, option, operation);
};

// Sets `cryptoSetup` on user documents read from or saved to the database:
// { usdt, usdc }, true when the user has an account with that currency's enabled
// provider. Documents loaded without `identifier` are skipped.
export const attachCryptoSetup = async (docs: any) => {
  const users = [docs].flat().filter((doc) => doc?.identifier);

  if (!users.length) return;

  try {
    // Reads only: this runs inside user queries, so a cache miss must not
    // rebuild the settings document the way retrieveSettings does
    const settings =
      (await getCache<ISettings>(`${cacheKey.SETTINGS}:FULL`)) ??
      (await Settings.findOne().lean<ISettings>());

    if (!settings) return;

    const services = Object.values(CryptoCurrencyEnum).map((currency) => ({
      key: currency.toLowerCase(),
      name: resolveCryptoService(settings, currency)?.name,
    }));

    for (const user of users) {
      user.cryptoSetup = Object.fromEntries(
        services.map(({ key, name }) => [
          key,
          Boolean(name && user.identifier[name]),
        ]),
      );
    }
  } catch (error) {
    // A settings outage must not fail the user query itself
    logger.error(`Unable to compute cryptoSetup: ${(error as Error).message}`);
  }
};

// ---------------------------------------------------------------------------
// Wallets
// ---------------------------------------------------------------------------

const isNgn = (currency: string) =>
  currency.toUpperCase() === FiatCurrencyEnum.NGN;

export const cryptoWalletKey = (currency: string) =>
  currency.toLowerCase() as TCryptoWalletKey;

// Mongo path of the balance a swap currency lives in. NGN is the user's fiat
// wallet; everything else must be a crypto wallet axle supports.
export const walletBalanceField = (currency: string) => {
  const upper = currency.toUpperCase();

  if (isNgn(upper)) return `wallet.fiat.${FiatCurrencyEnum.NGN}.balance`;

  if (!Object.values(CryptoCurrencyEnum).includes(upper as CryptoCurrencyEnum)) {
    throw new AppError(`${upper} wallet is not supported`);
  }

  return `wallet.crypto.${cryptoWalletKey(upper)}.balance`;
};

export const walletBalance = (user: IUserDocument, currency: string) => {
  const upper = currency.toUpperCase();

  if (isNgn(upper)) {
    return user.wallet?.fiat?.[FiatCurrencyEnum.NGN]?.balance ?? 0;
  }

  return user.wallet?.crypto?.[cryptoWalletKey(upper)]?.balance ?? 0;
};

export const cryptoWalletCheck = (
  user: IUserDocument,
  currency: string,
  amount: number,
) => {
  if (walletBalance(user, currency) < Math.abs(amount)) {
    throw new AppError(
      `${currency.toUpperCase()} balance too low! Top up to proceed`,
    );
  }
};

// Atomically debit the user's NGN or crypto wallet. The `balance >= amount`
// condition is the source of truth — a null update means insufficient funds.
export const debitWallet = async (option: {
  userId: unknown;
  currency: string;
  amount: number;
  // When set, the debit also earns axle coins for this service
  service?: AxleCoinService;
  session?: ClientSession;
}) => {
  const { userId, currency, amount, service, session } = option;

  const absAmount = Math.abs(amount);
  const field = walletBalanceField(currency);
  const coins = service ? await axleCoinsFor(service) : 0;

  const updatedUser = await User.findOneAndUpdate(
    { _id: userId, [field]: { $gte: absAmount } },
    {
      $inc: {
        [field]: -absAmount,
        ...(coins && { "wallet.axleCoins": coins }),
      },
    },
    { new: true, session },
  );

  if (!updatedUser) {
    throw new AppError(
      `Unable to debit ${currency.toUpperCase()} wallet. Please try again.`,
    );
  }

  return updatedUser;
};

// Atomically credit the user's NGN or crypto wallet (a swap credit, a deposit,
// or a refund). Returns null when the user no longer exists so callers decide
// how loud to be about it.
export const creditWallet = async (option: {
  userId: unknown;
  currency: string;
  amount: number;
  // When set, the axle coins earned by the original debit are taken back
  service?: AxleCoinService;
  session?: ClientSession;
}) => {
  const { userId, currency, amount, service, session } = option;

  const absAmount = Math.abs(amount);
  const field = walletBalanceField(currency);
  const coins = service ? await axleCoinsFor(service) : 0;

  return await User.findOneAndUpdate(
    { _id: userId },
    {
      $inc: {
        [field]: absAmount,
        ...(coins && { "wallet.axleCoins": -coins }),
      },
    },
    { new: true, session },
  );
};

// Saves the user's deposit address on the crypto wallet, replacing any previous
// one. Returns the updated user.
export const saveCryptoAddress = async (
  userId: unknown,
  currency: string,
  data: Pick<
    IQuidaxPaymentAddressData,
    "address" | "reference" | "network" | "currency"
  >,
) => {
  const base = `wallet.crypto.${cryptoWalletKey(currency)}`;

  return await User.findByIdAndUpdate(
    userId,
    {
      $set: {
        [`${base}.address`]: data.address,
        [`${base}.reference`]: data.reference,
        [`${base}.network`]: data.network,
        [`${base}.currency`]: data.currency,
      },
    },
    { new: true },
  );
};

// ---------------------------------------------------------------------------
// Quidax sub-account email
// ---------------------------------------------------------------------------

// The local part of the email is encrypted before it goes to Quidax so the
// user's real address never leaves axle. Quidax echoes it back in webhooks.
export const encryptQuidaxEmail = (email: string) => {
  const [local = "", domain = ""] = email.split("@");

  return `${encryptData(local)}@${domain}`;
};

export const decryptQuidaxEmail = (email: string) => {
  const [local = "", domain = ""] = email.split("@");

  return `${decryptData(local)}@${domain}`;
};

// ---------------------------------------------------------------------------
// Swap pricing
// ---------------------------------------------------------------------------

export interface ISwapQuote {
  quotationId: string;
  fromCurrency: string;
  toCurrency: string;
  fromAmount: number;
  toAmount: number;
  rate: number;
  rateCurrency: string;
  expiresAt: string;
}

// Applies axle's markup (a percentage from settings) to the provider's rate.
export const rateTransformer = (
  swapInfo: ISwapQuote,
  checkServiceMarkup: number,
) => {
  const { rate, fromAmount, toCurrency } = swapInfo;

  const modifiedRate = rate - (rate * checkServiceMarkup) / 100;
  const modifiedToAmount = modifiedRate * fromAmount;

  // Floor (never round up) so the credited amount is always <= what the
  // provider returns, keeping commission = actualToAmount - creditAmount >= 0.
  return {
    ...swapInfo,
    rate: modifiedRate,
    toAmount: currencyPrecision(toCurrency, modifiedToAmount),
  };
};

// A human-readable rate that is always >= 1, so it never serializes in
// scientific notation. Picks whichever direction is the larger number, which
// for NGN<->crypto pairs is always the NGN-per-crypto side.
export const displaySwapRate = (
  fromAmount: number,
  toAmount: number,
): number => {
  if (!fromAmount || !toAmount) return 0;

  const forward = fromAmount / toAmount;
  const inverse = toAmount / fromAmount;
  const friendly = forward >= 1 ? forward : inverse;

  return Number(friendly.toFixed(2));
};

// Splits a raw provider quote into the user's credit (markup applied) and
// axle's commission.
export const computeSwapBreakdown = (
  quote: ISwapQuote,
  serviceRate: number,
) => {
  const actualToAmount = Number(quote.toAmount);
  const transformed = rateTransformer(quote, serviceRate).toAmount;

  // Hard clamp: a user is never credited more than the provider gave us.
  // Guards the edge case where the provider's to_amount is truncated below
  // `rate x fromAmount`, which would otherwise leak a negative commission.
  const creditAmount = Math.min(transformed, actualToAmount);

  return {
    actualToAmount,
    creditAmount,
    commission: actualToAmount - creditAmount,
  };
};

// ---------------------------------------------------------------------------
// Withdrawal fees
// ---------------------------------------------------------------------------

const profit = (gasFee: number, markupPercent: number) =>
  (gasFee * markupPercent) / 100;

type IMarkedTier = IQuidaxWithdrawalFeeTier & { commission?: number };
export type IMarkedGasFees = Omit<IQuidaxWithdrawalFeeData, "fee"> & {
  fee: number | IMarkedTier[];
  commission?: number;
};

// Adds axle's markup (a percentage) on top of the network fee. With
// `showCommission` the markup is returned too, for settlement bookkeeping —
// never expose that one to clients.
export const markedUpGasFees = (
  gasFees: IQuidaxWithdrawalFeeData,
  markup: number,
  showCommission = false,
): IMarkedGasFees => {
  if (gasFees.type === "flat") {
    const rawFee = Number(gasFees.fee);
    const commission = profit(rawFee, markup);

    return {
      ...gasFees,
      fee: rawFee + commission,
      ...(showCommission && { commission }),
    };
  }

  return {
    ...gasFees,
    fee: (gasFees.fee as IQuidaxWithdrawalFeeTier[]).map((tier) => {
      const rawValue = Number(tier.value);
      const commission = profit(rawValue, markup);

      return {
        ...tier,
        value: rawValue + commission,
        ...(showCommission && { commission }),
      };
    }),
  };
};

// Resolves the single fee (and axle's cut of it) that applies to `amount`
// from a marked-up fee, whether it is flat or tiered.
export const resolveWithdrawalFee = (
  markedFee: IMarkedGasFees,
  amount: number,
) => {
  if (markedFee.type === "flat") {
    return {
      fee: Number(markedFee.fee),
      commission: markedFee.commission ?? 0,
    };
  }

  const tier = (markedFee.fee as IMarkedTier[]).find(
    (t) => amount >= t.min && amount <= t.max,
  );

  // An amount outside every tier must not silently become a free withdrawal:
  // Quidax would still charge the network fee to axle's main account.
  if (!tier) {
    throw new AppError("This amount is outside the supported withdrawal range");
  }

  return {
    fee: Number(tier.value),
    commission: tier.commission ?? 0,
  };
};

// Quidax answers a request it refused (bad address, insufficient float, ...)
// with `{ status: "error", message }`, either as a 200 body or as an HTTP error
// body. That is a definitive "nothing was done", unlike a timeout or dropped
// connection where the outcome is unknown. Returns the reason, or null when the
// failure is ambiguous.
export const quidaxRejection = (
  error: Record<string, any> | null | undefined,
): string | null => {
  const body = (error?.errorData ?? error) as
    | { status?: string; message?: string }
    | undefined;

  return body?.status === "error"
    ? (body.message ?? "Rejected by provider")
    : null;
};

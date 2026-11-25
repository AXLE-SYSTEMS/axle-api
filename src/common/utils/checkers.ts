import type { ClientSession } from "mongoose";
import { Card, User, type IUserDocument } from "@/model";
import { CardBrandEnum, CardVariantEnum, FiatCurrencyEnum } from "../enum";
import { cacheKey } from "../constant";
import type {
  IBiller,
  ICardServiceCheck,
  ICardSettings,
  INgnCardBrandProperties,
  IDisco,
  ISettings,
  AxleCoinService,
  IUser,
} from "../interface";
import AppError from "./app-error";
import { deleteCache, getCache, incrCache, setCache } from "./cache";
import { compareHash } from "./helper";
import { retrieveSettings } from "./settings";
import { vitalSwapPayingAccountConsent } from "@/provider";

export const walletCheck = (balance: number, amount: number) => {
  if (balance < Math.abs(amount)) {
    throw new AppError("Balance too low! Top up to proceed", 400);
  }
};

// Bill payments (airtime, data, gift cards, electricity, cable) are only
// available to users with a verified BVN.
export const bvnCheck = (user: IUserDocument) => {
  if (!user.kyc?.bvn?.completed) {
    throw new AppError("Verify your BVN to use this service", 403);
  }
};

export const passcodeCheck = async (
  passcode: string,
  userPasscode?: string,
) => {
  if (!userPasscode) {
    throw new AppError("You do not have a passcode. Create one first!", 400);
  }

  const isValid = await compareHash(passcode, userPasscode);

  if (!isValid) {
    throw new AppError(
      "Nope! That is not your current passcode. Try again!",
      400,
    );
  }
};

// Wrong-PIN lockout: after PIN_MAX_ATTEMPTS failures the user is locked out
// for PIN_LOCK_SECONDS. Counters live in the cache, keyed per user.
const PIN_MAX_ATTEMPTS = 10;
const PIN_LOCK_SECONDS = 15 * 60;
const pinLockKey = (userId: string) => `PIN_LOCK:${userId}`;
const pinAttemptKey = (userId: string) => `PIN_WRONG_ATTEMPTS:${userId}`;
const pinLockError = new AppError(
  "Too many wrong PIN attempts. Please try again in 15 minutes.",
  429,
);

export const pinCheck = async (
  pin: string,
  userPin?: string,
  userId?: string,
) => {
  if (!userPin) {
    throw new AppError("You do not have a PIN. Create one first!", 400);
  }

  if (userId) {
    const pinLock = await getCache(pinLockKey(userId));
    if (pinLock) {
      throw pinLockError;
    }
  }

  const isPinValid = await compareHash(pin, userPin);

  if (!isPinValid) {
    if (userId) {
      const attempts = await incrCache(pinAttemptKey(userId), PIN_LOCK_SECONDS);
      if (attempts >= PIN_MAX_ATTEMPTS) {
        await setCache(pinLockKey(userId), true, PIN_LOCK_SECONDS);
        throw pinLockError;
      }
    }
    throw new AppError("Nope! That is not your current PIN. Try again!", 400);
  }

  if (userId) {
    await deleteCache(pinAttemptKey(userId));
  }
};

// Run all checks before proceeding with a transaction
export const runCheck = async (options: {
  user: IUserDocument;
  amount: number;
  pin: string;
  currency: FiatCurrencyEnum;
}) => {
  const { user, amount, currency, pin } = options;

  const wallet = user.wallet.fiat[currency];

  if (!wallet) {
    throw new AppError(`You need to create a wallet for ${currency}`);
  }

  await pinCheck(pin, user?.pin, String(user._id));
  walletCheck(wallet.balance, amount);
};

// Axle coins earned per purchase of a service: the flat `services[service]`
// value from settings. Returns 0 when the config isn't in settings yet.
export const axleCoinsFor = async (service: AxleCoinService) => {
  const settings = await retrieveSettings(`${cacheKey.SETTINGS}:FULL`);
  const config = settings?.axleCoins;

  if (!config?.nairaPerCoin) {
    return 0;
  }

  return config.services[service] ?? 0;
};

// Atomically debit the user's fiat wallet for the given currency. The
// `balance >= amount` condition is the source of truth — a null return means
// insufficient funds.
export const chargeUser = async (option: {
  user: IUserDocument;
  amount: number;
  currency: FiatCurrencyEnum;
  // When set, the purchase also earns axle coins for this service
  service?: AxleCoinService;
  session?: ClientSession;
}) => {
  const { user, amount, currency, service, session } = option;

  const absAmount = Math.abs(amount);
  const balanceField = `wallet.fiat.${currency}.balance`;
  const coins = service ? await axleCoinsFor(service) : 0;

  const updatedUser = await User.findOneAndUpdate(
    {
      _id: user._id,
      [balanceField]: { $gte: absAmount },
    },
    {
      $inc: {
        [balanceField]: -absAmount,
        ...(coins && { "wallet.axleCoins": coins }),
      },
    },
    { new: true, session },
  );

  if (!updatedUser) {
    throw new AppError("Unable to complete transaction. Try again");
  }

  return updatedUser;
};

// Atomically credit the user's fiat wallet (e.g. refund on a failed charge).
export const refundUser = async (option: {
  user: IUserDocument;
  amount: number;
  currency: FiatCurrencyEnum;
  // When set, the axle coins earned by the original charge are taken back
  service?: AxleCoinService;
  session?: ClientSession;
}) => {
  const { user, amount, currency, service, session } = option;

  const absAmount = Math.abs(amount);
  const balanceField = `wallet.fiat.${currency}.balance`;
  const coins = service ? await axleCoinsFor(service) : 0;

  const updatedUser = await User.findOneAndUpdate(
    { _id: user._id },
    {
      $inc: {
        [balanceField]: absAmount,
        ...(coins && { "wallet.axleCoins": -coins }),
      },
    },
    { new: true, session },
  );

  if (!updatedUser) {
    throw new AppError("Unable to complete transaction. Try again");
  }

  return updatedUser;
};

export const billServiceCheck = async (
  category: keyof Pick<
    ISettings,
    "airtime" | "electricity" | "cable" | "regularData" | "moneyTransfer"
  >,
  entity: string,
) => {
  const settings = await retrieveSettings(`${cacheKey.SETTINGS}:FULL`);

  if (!settings) {
    throw new AppError("Service not available");
  }

  const categorySettings = settings[category];

  /**
   * regular data and airtime have a similar structure, and can share behaviors
   **/
  let operator:
    | (typeof settings.electricity)["discos"]
    | (typeof settings.cable)["networks"]
    | (typeof settings.moneyTransfer)["options"]
    | IBiller["networks"]
    | undefined;

  switch (category) {
    case "electricity":
      operator = (categorySettings as typeof settings.electricity)?.discos;
      break;
    case "cable":
      operator = (categorySettings as typeof settings.cable)?.networks;
      break;
    case "moneyTransfer":
      operator = (categorySettings as typeof settings.moneyTransfer)?.options;
      break;
    default:
      /**
       * This works for both airtime and regularData
       */
      operator = (categorySettings as IBiller)?.networks;
      break;
  }

  let charge = 0;

  if ("charge" in categorySettings) {
    charge = categorySettings.charge!;
  }

  if (!categorySettings?.enabled || !operator[entity]?.enabled) return null;

  const providers = operator[entity]?.providers;

  if (!providers) return null;

  const enabledProviders = Object.entries(providers).find(
    ([_, provider]) => provider?.enabled,
  );

  if (!enabledProviders) return null;

  return enabledProviders.length
    ? {
        /**
         * enabled providers returns an array of [key, value]
         * we need to return the key as the name of the provider
         * and the value as the rest of the provider object
         * so we use the spread operator for the remaining data
         * to have one object
         */
        name: enabledProviders[0],
        ...(category === "electricity" && {
          code: (operator[entity] as IDisco)?.code,
        }),
        ...enabledProviders[1],
        charge,
        entityName: operator[entity]?.name,
      }
    : null;
};

// Cheap data has no providers in settings — the provider lives on each plan
export const cheapDataService = async (network: string) => {
  const settings = await retrieveSettings(`${cacheKey.SETTINGS}:FULL`);

  if (!settings) {
    throw new AppError("Service not available");
  }

  if (!settings.cheapData?.enabled) return null;

  const checkNetwork = settings.cheapData.networks[network];

  if (!checkNetwork?.enabled) return null;

  return checkNetwork;
};

// Resolves the currently enabled giftcard provider, folding the top-level
// service charge into the returned provider object.
export const giftcardServiceCheck = async () => {
  const settings = await retrieveSettings(`${cacheKey.SETTINGS}:FULL`);

  if (!settings) {
    throw new AppError("Service not available");
  }

  const giftcardSettings = settings.giftcard;

  const charge = giftcardSettings?.charge || 0;

  const providers = giftcardSettings?.providers;

  if (!providers) return null;

  const enabledProviders = Object.entries(providers).find(
    ([_, provider]) => provider?.enabled,
  );

  if (!enabledProviders) return null;

  return enabledProviders.length
    ? {
        name: enabledProviders[0],
        ...enabledProviders[1],
        charge,
      }
    : null;
};

// Resolves the currently enabled eSIM provider. Returns null when the eSIM
// service is disabled or no provider is enabled. The returned object carries
// the provider's `markup` (%) and `rate` (Naira per USD) used to price packages.
export const esimServiceCheck = async () => {
  const settings = await retrieveSettings(`${cacheKey.SETTINGS}:FULL`);

  if (!settings) {
    throw new AppError("Service not available");
  }

  const esimSettings = settings.esim;

  // eSIM service must be turned on at the top level.
  if (!esimSettings?.enabled) return null;

  const providers = esimSettings?.providers;

  if (!providers) return null;

  const enabledProviders = Object.entries(providers).find(
    ([_, provider]) => provider?.enabled,
  );

  if (!enabledProviders) return null;

  return enabledProviders.length
    ? {
        name: enabledProviders[0],
        ...enabledProviders[1],
      }
    : null;
};

// Resolves the currently enabled multi-currency provider for the requested
// currency. Returns null when the service, currency, or provider is disabled.
export const checkMultiCurrencyService = async (currency: FiatCurrencyEnum) => {
  const settings = await retrieveSettings(`${cacheKey.SETTINGS}:FULL`);

  if (!settings) {
    throw new AppError("Service not available");
  }

  const multiCurrencySettings = settings.multiCurrency;

  if (!multiCurrencySettings?.enabled) return null;

  const currencySettings =
    multiCurrencySettings.currencies[currency.toLowerCase()];

  if (!currencySettings?.enabled) return null;

  const enabledProvider = Object.entries(currencySettings.providers).find(
    ([_, provider]) => provider?.enabled,
  );

  if (!enabledProvider) return null;

  return {
    name: enabledProvider[0],
    ...enabledProvider[1],
  };
};

// Resolve the card settings for a given variant/currency/brand and confirm the
// requested purpose (create/fund/withdraw) is enabled. Returns the merged brand
// properties + custom rates, or null when the service/brand is unavailable.
export const cardServiceCheck = async (
  currency: FiatCurrencyEnum,
  cardBrand: CardBrandEnum,
  purpose: "create" | "fund" | "withdraw",
  variant: CardVariantEnum,
): Promise<ICardServiceCheck | null> => {
  const settings = await retrieveSettings(`${cacheKey.SETTINGS}:FULL`);

  if (!settings) {
    throw new AppError("Service not available");
  }

  const currencyKey = currency.toLowerCase();
  const brandKey = cardBrand.toLowerCase();

  const cardVariant = settings.cards[variant] as ICardSettings | undefined;
  const brandSettings =
    cardVariant?.currency[currencyKey]?.brandConfig?.[brandKey];

  // Service must be active and the brand must permit this purpose
  if (!cardVariant?.active || !brandSettings?.[purpose]) return null;

  return {
    ...brandSettings,
    rate: cardVariant.customRates,
  };
};

// Settings brand keys for Naira cards (note afriGo is camelCase in the schema).
const NGN_BRAND_KEY: Partial<Record<CardBrandEnum, string>> = {
  [CardBrandEnum.VERVE]: "verve",
  [CardBrandEnum.AFRIGO]: "afriGo",
};

// Resolve the Naira card settings for a brand and confirm the requested
// purpose (create/withdraw) is enabled. Returns null when unavailable.
export const ngnCardServiceCheck = async (
  cardBrand: CardBrandEnum,
  purpose: "create" | "withdraw",
): Promise<INgnCardBrandProperties | null> => {
  const settings = await retrieveSettings(`${cacheKey.SETTINGS}:FULL`);

  if (!settings) {
    throw new AppError("Service not available");
  }

  const brandKey = NGN_BRAND_KEY[cardBrand];
  const brandSettings = brandKey
    ? settings.cards.ngn?.brandConfig?.[brandKey]
    : undefined;

  if (!brandSettings?.[purpose]) return null;

  return brandSettings;
};

// Set a card's balance to the provider-reported value (absolute, not an
// increment). On funding we also reset the decline counter.
export const cardBalanceUpdate = async (
  cardId: string,
  user: IUserDocument,
  balance: number,
  option?: {
    purpose?: "funding" | "withdrawal";
    session?: ClientSession;
  },
) => {
  const { session, purpose } = option || {};

  return await Card.findOneAndUpdate(
    { _id: cardId, user: user._id },
    {
      $set: {
        balance,
        ...(purpose === "funding" && { declineCount: 0 }),
      },
    },
    { new: true, session },
  );
};

export const cardRateService = async (variant: CardVariantEnum) => {
  const settings = await retrieveSettings(`${cacheKey.SETTINGS}:FULL`);

  if (!settings) {
    throw new AppError("Service not available");
  }

  return (settings?.cards[variant] as ICardSettings | undefined)?.customRates;
};

export const checkConsent = async (id: string) => {
  const consent = await vitalSwapPayingAccountConsent(id);

  if (consent.error || !consent.data) {
    throw new AppError("Unable to set up your profile. Try again");
  }

  return { data: consent.data };
};

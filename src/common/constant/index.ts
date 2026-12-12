import type {
  IBadgeJob,
  IGenerateMultiCurrency,
  IReferralBonusJob,
  IReferralJoinJob,
  ITransactionScoreJob,
  IKycCompleteJob,
  IProcessStaticAccount,
  IRecoverSwap,
  IConvertHeicJob,
} from "@/job";
import type { ISaveBeneficiaryJob, ISendMail } from "../interface";
import type { IUploadImageToDigitalOceanJob } from "../interface";
import { FiatCurrencyEnum } from "../enum";

export type JOB_TYPE =
  | "SEND_EMAIL"
  | "PROCESS_STATIC_ACCOUNT"
  | "UPLOAD_IMAGE_TO_DIGITAL_OCEAN"
  | "GENERATE_MULTICURRENCY_ACCOUNT"
  | "VITALSWAP_WALLET"
  | "SAVE_BENEFICIARY"
  | "PROCESS_REFERRAL_BONUS"
  | "PROCESS_REFERRAL_JOIN"
  | "PROCESS_TRANSACTION_SCORE"
  | "PROCESS_BADGE"
  | "PROCESS_KYC_COMPLETE"
  | "RECOVER_SWAP"
  | "CONVERT_HEIC";

export type TJobData =
  | ISendMail
  | IProcessStaticAccount
  | IUploadImageToDigitalOceanJob
  | IGenerateMultiCurrency
  | ISaveBeneficiaryJob
  | IReferralBonusJob
  | IReferralJoinJob
  | ITransactionScoreJob
  | IBadgeJob
  | IKycCompleteJob
  | IRecoverSwap
  | IConvertHeicJob;

export const cacheKey = {
  SETTINGS: "settings",
  LEADERBOARD: "leaderboard",
  CHEAP_DATA_KEY: "cheap-data",
  REGULAR_DATA_KEY: "regular-data",
  EVERSEND_TOKEN_KEY: "eversend-token",
  GLOESIM_TOKEN_KEY: "gloesim-token",
  GLOESIM_COUNTRY_KEY: "gloesim-country",
  BLAAC_TOKEN_KEY: "blaac-token",
  PERMISSION: "permission",
};

export const TxnDesc = {
  airtimePurchase: "Airtime purchase",
  dataPurchase: "Data purchase",
  tvSubscription: "TV Subscription purchase",
  electricity: "Electricity purchase",
  buyGiftCard: "Giftcard purchase",
  esimPurchase: "eSIM purchase",
  wallet2Wallet: "Axle to axle transfer",
  wallet2Bank: "Outbound transfer",
  topUp: "Inbound Transfer",
  dollarCardCreation: "Dollar card creation",
  nairaCardCreation: "Naira card creation",
  nairaCardSpend: "Naira card spend",
  dollarCardFunding: "Dollar card funding",
  dollarCardWithdrawal: "Dollar card withdrawal",
  dollarCardTermination: "Dollar card termination",
  nairaCardTermination: "Naira card termination",
  rewardTransfer: "Reward transfer to wallet",
  axleCoinsSwap: "Axle coins swap",
  cryptoDeposit: "Crypto deposit",
  cryptoSwapCredit: "Crypto swap credit",
  cryptoSwapDebit: "Crypto swap debit",
  cryptoWithdrawal: "Crypto withdrawal",
};

// Quidax's own handle for the main (parent) account, used in API paths
export const QUIDAX_MAIN_ACCOUNT = "me";

// Stages a crypto swap's debit transaction moves through (meta.swapStage).
// DEBITED -> CREDIT_CREATED -> NOTIFIED. Each stage is persisted before the
// next one runs, so a replayed webhook resumes from the last completed stage.
export const SwapStage = {
  DEBITED: "DEBITED",
  CREDIT_CREATED: "CREDIT_CREATED",
  NOTIFIED: "NOTIFIED",
  FAILED: "FAILED",
} as const;

// ISO 8583 response codes Sudo expects back from an authorization.request
export const SudoAuthCode = {
  APPROVED: "00",
  INVALID_CARD: "14",
  INVALID_AMOUNT: "13",
  INSUFFICIENT_FUNDS: "51",
  NOT_PERMITTED: "57",
  RESTRICTED_CARD: "62",
  SYSTEM_ERROR: "96",
} as const;

// Option keys under `settings.moneyTransfer.options`
export const ServiceCheck = {
  WALLET_TO_WALLET: "walletToWallet",
  WALLET_TO_BANK: "walletToBank",
};

// Default billing/ID details used when provisioning an Eversend card user and
// card. These are placeholders while KYC is not yet collected on the user — swap
// them for the user's real KYC data once address/ID capture is in place.
export const DEFAULT_CARD_ADDRESS = {
  address: "8 The Green Ste R",
  city: "Dover County",
  state: "Delaware",
  zipCode: "19901",
  country: "US",
};

export const validationConstants = {
  NUMBER_GREATER_THAN_ZERO: "Amount must be greater than zero.",
};

// Fields hidden from non-privileged reads (mirrors the model's `select: false`)
export const SENSITIVE_TRANSACTION_FIELDS =
  "+responsePayload +requestPayload +settlement +meta +provider +initialBalance +finalBalance";

export const SENSITIVE_BENEFICIARY_FIELDS = "+createdBy +isDeleted";

// Single source of truth for user fields that must never reach an API response.
export const SENSITIVE_USER_FIELDS =
  "+passcode +pin +jti +referredBy +messageToken +isDeleted +__v +kyc.bvn.details +kyc.bvn.identifier +kyc.nin.details +kyc.nin.identifier +kyc.passport.details +kyc.passport.identifier +badge.services +wallet.crypto.usdt.reference +wallet.crypto.usdc.reference";

// Admin fields hidden by `select: false` on the model
export const SENSITIVE_ADMIN_FIELDS =
  "+password +jti +twoFA.secret +twoFA.verificationTime +invitation.code +isDeleted";

export interface IApiResponse<T = null> {
  data?: T;
  error?: Record<string, any> | null;
}

// Non-NGN fiat currencies provisioned through the multicurrency flow. NGN is
// handled by the safehaven static-account job and never enters PROCESSING here.
export const MULTICURRENCY_FIATS = [
  FiatCurrencyEnum.USD,
  FiatCurrencyEnum.GBP,
  FiatCurrencyEnum.EUR,
] as const;

export * from "./state-city";

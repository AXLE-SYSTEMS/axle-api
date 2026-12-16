export enum GenderEnum {
  MALE = "Male",
  FEMALE = "Female",
}

export enum OtpPrefixEnum {
  OTP_ATTEMPT = "OTP_ATTEMPT",
  OTP_STORE = "OTP_STORE",
  OTP_FINALIZER = "OTP_FINALIZER",
}

export enum FiatCurrencyEnum {
  NGN = "NGN",
  USD = "USD",
  GBP = "GBP",
  EUR = "EUR",
}

export enum FiatCurrencyCountryEnum {
  NGN = "NG",
  USD = "US",
  GBP = "GB",
  EUR = "EU",
}

export enum CryptoCurrencyEnum {
  USDT = "USDT",
  USDC = "USDC",
}

export enum OtpContextEnum {
  RESET_PASSCODE = "RESET_PASSCODE",
  // Admin password reset
  RESET_PASSWORD = "RESET_PASSWORD",
  VERIFY_EMAIL = "VERIFY_EMAIL",
  RESET = "RESET_PIN",
}

export enum AdminRoleEnum {
  ADMIN = "ADMIN",
  SUPER_ADMIN = "SUPER_ADMIN",
  OPERATION = "OPERATION",
  SUPPORT = "SUPPORT",
}

// SUPER_ADMIN bypasses these (see permissionGuard)
export enum AdminPermissionEnum {
  READ_DASHBOARD = "read:dashboard",
  READ_USER = "read:user",
  READ_CARD = "read:card",
  READ_TRANSACTION = "read:transaction",
  READ_AUDIT_LOG = "read:auditLog",
  READ_TEAM = "read:team",
  READ_MERCHANT = "read:merchant",
  READ_BUSINESS = "read:business",
  READ_SETTING = "read:setting",
  READ_CAMPAIGN = "read:campaign",
  READ_NOTIFICATION = "read:notification",
  UPDATE_USER = "update:user",
  UPDATE_CARD = "update:card",
  UPDATE_BUSINESS = "update:business",
  UPDATE_PERMISSION = "update:permission",
  READ_KYC = "read:kyc",
  READ_VOUCHER = "read:voucher",
  UPDATE_VOUCHER = "update:voucher",
}

// How the admin dashboard groups the permission catalog (GET /admin/permission)
export enum AdminPermissionGroupEnum {
  PAGE = "Page",
  FEATURE = "Feature",
}

// How often a client shows an in-app notification
export enum DisplayModeEnum {
  ALWAYS = "ALWAYS",
  PER_TIME_OF_DAY = "PER_TIME_OF_DAY",
  ONCE = "ONCE",
}

export enum DisplayEnum {
  TEXT = "TEXT",
  IMAGE = "IMAGE",
}

export enum DisplayTypeEnum {
  INFO = "INFO",
  BANNER = "BANNER",
  SLIDE = "SLIDE",
}

// Only authenticator-app (TOTP) 2FA is supported
export enum TwoFactorTypeEnum {
  APP = "APP",
}

// Customer account status, toggled by admins (GET /admin/user/suspend/:id)
export enum AccountStatusEnum {
  ACTIVE = "ACTIVE",
  SUSPENDED = "SUSPENDED",
}

export enum GloesimPackageTypeEnum {
  DATA_ONLY = "DATA-ONLY",
  DATA_VOICE_SMS = "DATA-VOICE-SMS",
}

export enum HttpMethod {
  GET = "GET",
  POST = "POST",
  PATCH = "PATCH",
  PUT = "PUT",
  DELETE = "DELETE",
}

export enum DiscosEnum {
  ABA = "Aba Electricity",
  AEDC = "Abuja Electricity",
  BEDC = "Benin Electricity",
  EEDC = "Enugu Electricity",
  EKEDC = "Eko Electricity",
  IBEDC = "Ibadan Electricity",
  IKEDC = "Ikeja Electricity",
  JED = "Jos Electricity",
  KAEDCO = "Kaduna Electricity",
  KEDCO = "Kano Electricity",
  PHED = "Port Harcourt Electricity",
  YEDC = "Yola Electricity",
}

export enum CardBrandEnum {
  MASTERCARD = "MasterCard",
  VISA = "Visa",
  AFRIGO = "AfriGo",
  VERVE = "Verve",
}

export enum StatusEnum {
  PROCESSING = "PROCESSING",
  SUCCESS = "SUCCESS",
  FAILED = "FAILED",
  REVERSAL = "REVERSAL",
}

export enum PurposeEnum {
  POWER = "POWER",
  AIRTIME = "AIRTIME",
  DATA = "DATA",
  CABLE = "CABLE",
  GIFTCARD = "GIFTCARD",
  WALLET = "WALLET",
  TRANSFER = "TRANSFER",
  CARDS = "CARDS",
  ESIM = "ESIM",
  CRYPTO = "CRYPTO",
  REFER_AND_EARN = "REFER AND EARN",
}

export enum ActivityEnum {
  CREDIT = "CREDIT",
  DEBIT = "DEBIT",
}

export enum VendorEnum {
  VTPASS = "vtpass",
  SAFE_HAVEN = "safehaven",
  RELOADLY = "reloadly",
  EVERSEND = "eversend",
  GLOESIM = "gloesim",
  AXLE = "axle",
  VITALSWAP = "vitalswap",
  BLAAC = "blaac",
  SUDO = "sudo",
  QUIDAX = "quidax",
}

export enum CardVariantEnum {
  ASCEND = "ascend",
  ORIGIN = "origin",
}

export enum NgnCardVariantEnum {
  PHYSICAL = "physical",
  VIRTUAL = "virtual",
}

export enum CardStatusEnum {
  ACTIVE = "active",
  INACTIVE = "inactive",
  FROZEN = "frozen",
  TERMINATED = "terminated",
}

export enum CardTypeEnum {
  PHYSICAL = "physical",
  VIRTUAL = "virtual",
}

export enum ErrorLevelEnum {
  PROVIDER = "PROVIDER",
  SYSTEM = "SYSTEM",
}

export enum VtpassCableEnum {
  CHANGE = "change",
  RENEW = "RENEW",
}

export enum KycEnum {
  BVN = "bvn",
  NIN = "nin",
  PASSPORT = "passport",
  ADDRESS = "address",
  SELFIE = "selfie",
}

export enum WalletStatusEnum {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  GENERATED = 'GENERATED',
}

export enum SelfieStatusEnum {
  NOT_SUBMITTED = "NOT_SUBMITTED",
  PENDING = "PENDING",
  APPROVED = "APPROVED",
  REJECTED = "REJECTED",
}

export enum BeneficiaryEnum {
  BANK = "BANK",
  CABLE = "CABLE",
  ELECTRICITY = "ELECTRICITY",
}

// Badge tiers, lowest to highest. Values match the keys of
// settings.referAndEarn.badge, and the order is the progression order.
export enum BadgeEnum {
  EXPLORER = "explorer",
  CONNECTOR = "connector",
  NAVIGATOR = "navigator",
  PATH_FINDER = "pathFinder",
  ARCHITECT = "architect",
  AMBASSADOR = "ambassador",
}

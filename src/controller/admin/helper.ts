import {
  FiatCurrencyEnum,
  reformatSensitiveFields,
  SENSITIVE_USER_FIELDS,
} from "@/common";

// Fields hidden from admin user listings. Aggregations skip the model's
// select:false and toObject rules, so list them all here. isDeleted stays
// visible so admins can see who has been deactivated.
export const ADMIN_HIDDEN_USER_FIELDS = [
  ...reformatSensitiveFields(SENSITIVE_USER_FIELDS).filter(
    (field) => field && field !== "isDeleted",
  ),
  ...Object.values(FiatCurrencyEnum).flatMap((currency) =>
    ["provider", "externalReference", "externalId"].map(
      (field) => `wallet.fiat.${currency}.accounts.${field}`,
    ),
  ),
];

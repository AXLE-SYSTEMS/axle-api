import {
  AppError,
  FiatCurrencyEnum,
  reformatSensitiveFields,
  SENSITIVE_ADMIN_FIELDS,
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

// Same idea for the team list: secrets go, isDeleted stays visible
export const ADMIN_HIDDEN_TEAM_FIELDS = reformatSensitiveFields(
  SENSITIVE_ADMIN_FIELDS,
).filter((field) => field && field !== "isDeleted");

// The encrypted PAN/CVV and the provider's customer id
export const ADMIN_HIDDEN_CARD_FIELDS = ["cardDetails", "externalCustomerId"];

// Expression operators can read any field by name, e.g. $regexMatch on "$password"
const BLOCKED_OPERATORS = new Set([
  "$expr",
  "$where",
  "$function",
  "$accumulator",
  "$jsonSchema",
]);

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// Every field path a Mongo filter reads, including inside $or/$and/$elemMatch
const collectFilterPaths = (value: unknown, prefix: string, out: string[]) => {
  if (Array.isArray(value)) {
    value.forEach((item) => collectFilterPaths(item, prefix, out));
    return;
  }

  if (!isPlainObject(value)) {
    if (prefix) out.push(prefix);
    return;
  }

  const keys = Object.keys(value);
  if (keys.length === 0 && prefix) out.push(prefix);

  for (const key of keys) {
    if (BLOCKED_OPERATORS.has(key)) {
      throw new AppError(`${key} is not allowed in filters`, 400);
    }

    if (key.startsWith("$")) {
      // The operator applies to the field at `prefix` ($regex, $in...) or
      // holds sub-filters for it ($elemMatch) or for the root ($or, $and)
      if (prefix) out.push(prefix);
      collectFilterPaths(value[key], prefix, out);
    } else {
      collectFilterPaths(value[key], prefix ? `${prefix}.${key}` : key, out);
    }
  }
};

// True when `path` is a hidden field, inside one, or a parent of one
const touchesHiddenField = (path: string, hidden: string[]) =>
  hidden.some(
    (field) =>
      path === field ||
      path.startsWith(`${field}.`) ||
      field.startsWith(`${path}.`),
  );

// Hidden fields are projected out of the results, but a filter, search or
// grouping on them would still reveal their values one guess at a time (for
// example a $regex on an admin's pending invite code). Reject those queries.
export const assertQueryAvoidsHiddenFields = (
  query: {
    filter?: Record<string, unknown>;
    search?: { fields: string[] };
    groupBy?: { field: string };
    sumField?: { field: string };
  },
  hidden: string[],
) => {
  const paths: string[] = [];

  collectFilterPaths(query.filter ?? {}, "", paths);
  paths.push(...(query.search?.fields ?? []));
  if (query.groupBy?.field) paths.push(query.groupBy.field);
  if (query.sumField?.field) paths.push(query.sumField.field);

  const blocked = paths.find((path) => touchesHiddenField(path, hidden));

  if (blocked) {
    throw new AppError(`You can't query the field "${blocked}"`, 400);
  }
};

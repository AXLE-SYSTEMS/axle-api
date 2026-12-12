import {
  AppError,
  FiatCurrencyEnum,
  sendResponse,
  superQuery,
  SuperQuerySchema,
  toDotNotation,
  validateRequestPayload,
} from "@/common";
import { catchAsync } from "@/middleware";
import { User, type IUserDocument } from "@/model";
import { endOfDay, startOfDay } from "date-fns";
import {
  ADMIN_HIDDEN_USER_FIELDS,
  assertQueryAvoidsHiddenFields,
} from "./helper";

// Account numbers live per currency under wallet.fiat.<currency>.accounts
const buildAccountNumberFilter = (accountNumber: string) => ({
  $or: Object.values(FiatCurrencyEnum).map((currency) => ({
    [`wallet.fiat.${currency}.accounts.accountNumber`]: accountNumber,
  })),
});

// Admin user search. Joins are not accepted: they could read other collections.
export const users = catchAsync(async (req, res) => {
  const { filter, pagination, sumField, groupBy, search } =
    await validateRequestPayload(req.body, SuperQuerySchema);

  assertQueryAvoidsHiddenFields(
    { filter, search, groupBy, sumField },
    ADMIN_HIDDEN_USER_FIELDS,
  );

  const {
    startDate,
    endDate,
    "account.accountNumber": accountNumber,
    ...rest
  } = toDotNotation(filter ?? {});

  const dateFilter: Record<string, Date> = {};
  if (startDate) dateFilter.$gte = startOfDay(new Date(startDate));
  if (endDate) dateFilter.$lte = endOfDay(new Date(endDate));

  // Dotted paths and $or aren't keys of the user type, hence the cast
  const query: Record<string, unknown> = {
    ...rest,
    ...(accountNumber
      ? buildAccountNumberFilter(String(accountNumber).trim())
      : {}),
    ...(startDate || endDate ? { createdAt: dateFilter } : {}),
  };

  const result = await superQuery(User, {
    filter: query as Partial<Record<keyof IUserDocument, unknown>>,
    pagination,
    search,
    sumField,
    groupBy,
    hiddenFields: ADMIN_HIDDEN_USER_FIELDS,
  });

  if (!result) throw new AppError("No users found");

  return sendResponse(res, 200, null, result);
});

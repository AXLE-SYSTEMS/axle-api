import {
  AppError,
  sendResponse,
  superQuery,
  SuperQuerySchema,
  validateRequestPayload,
  type ICard,
} from "@/common";
import { catchAsync } from "@/middleware";
import { Card } from "@/model";
import { endOfDay, startOfDay } from "date-fns";
import {
  ADMIN_HIDDEN_CARD_FIELDS,
  assertQueryAvoidsHiddenFields,
} from "./helper";

// Admin card search. Joins are not accepted from the client; the card owner's
// name is always joined in.
export const getCards = catchAsync(async (req, res) => {
  const { filter, pagination, sumField, groupBy, search } =
    await validateRequestPayload(req.body, SuperQuerySchema);

  assertQueryAvoidsHiddenFields(
    { filter, search, groupBy, sumField },
    ADMIN_HIDDEN_CARD_FIELDS,
  );

  const { startDate, endDate, negativeBalance, ...rest } = filter ?? {};

  const dateFilter: Record<string, Date> = {};
  if (startDate) dateFilter.$gte = startOfDay(new Date(startDate));
  if (endDate) dateFilter.$lte = endOfDay(new Date(endDate));

  const query: Record<string, unknown> = {
    ...rest,
    ...(startDate || endDate ? { createdAt: dateFilter } : {}),
    ...(negativeBalance === true ? { balance: { $lt: 0 } } : {}),
  };

  const cards = await superQuery(Card, {
    filter: query as Partial<Record<keyof ICard, unknown>>,
    joins: [
      {
        from: "users",
        localField: "user",
        foreignField: "_id",
        as: "user",
        single: true,
        pipeline: [{ $project: { firstName: 1, lastName: 1 } }],
      },
    ],
    pagination,
    search,
    sumField,
    groupBy,
    hiddenFields: ADMIN_HIDDEN_CARD_FIELDS,
  });

  if (!cards) throw new AppError("No cards found");

  return sendResponse(res, 200, null, cards);
});

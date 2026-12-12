import {
  AppError,
  sendResponse,
  superQuery,
  SuperQuerySchema,
  validateRequestPayload,
  type IAdmin,
} from "@/common";
import { catchAsync } from "@/middleware";
import { Admin } from "@/model";
import { endOfDay, startOfDay } from "date-fns";
import {
  ADMIN_HIDDEN_TEAM_FIELDS,
  assertQueryAvoidsHiddenFields,
} from "./helper";

// Admin team list. Deactivated members are included (isDeleted: true).
export const team = catchAsync(async (req, res) => {
  const { filter, pagination, sumField, groupBy, search } =
    await validateRequestPayload(req.body, SuperQuerySchema);

  assertQueryAvoidsHiddenFields(
    { filter, search, groupBy, sumField },
    ADMIN_HIDDEN_TEAM_FIELDS,
  );

  const { startDate, endDate, ...rest } = filter ?? {};

  const dateFilter: Record<string, Date> = {};
  if (startDate) dateFilter.$gte = startOfDay(new Date(startDate));
  if (endDate) dateFilter.$lte = endOfDay(new Date(endDate));

  const query: Record<string, unknown> = {
    ...rest,
    ...(startDate || endDate ? { createdAt: dateFilter } : {}),
  };

  const admins = await superQuery(Admin, {
    filter: query as Partial<Record<keyof IAdmin, unknown>>,
    pagination,
    search,
    sumField,
    groupBy,
    hiddenFields: ADMIN_HIDDEN_TEAM_FIELDS,
  });

  if (!admins) throw new AppError("No admin found");

  return sendResponse(res, 200, null, admins);
});

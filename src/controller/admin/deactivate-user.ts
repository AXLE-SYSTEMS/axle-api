import {
  AppError,
  HttpMethod,
  mongooseIdSchema,
  sendResponse,
  validateRequestPayload,
} from "@/common";
import { catchAsync } from "@/middleware";
import { AuditLog, User } from "@/model";

// Soft delete. Clearing the jti ends the customer's session right away;
// login and authGuard block deactivated customers from then on.
export const deactivateUser = catchAsync(async (req, res) => {
  const { id } = await validateRequestPayload(req.params, mongooseIdSchema);

  const admin = req.admin;
  if (!admin) throw new AppError("User not found", 401);

  const updated = await User.findByIdAndUpdate(
    id,
    { isDeleted: true, jti: "" },
    { new: true },
  );

  if (!updated) throw new AppError("User not found");

  await AuditLog.create({
    admin: admin._id,
    user: updated._id,
    action: HttpMethod.DELETE,
    resourceType: "User",
    description: `Admin ${admin.email} deactivated (soft-deleted) user ${updated.email}`,
    url: req.originalUrl,
    requestPayload: req.params,
  });

  return sendResponse(res, 200, "User deactivated successfully");
});

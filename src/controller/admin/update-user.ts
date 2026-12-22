import {
  adminUpdateUserSchema,
  AppError,
  HttpMethod,
  mongooseIdSchema,
  sendResponse,
  validateRequestPayload,
} from "@/common";
import { catchAsync } from "@/middleware";
import { AuditLog, User } from "@/model";

// Admin edit of a customer's profile. Customers use PATCH /user/update.
export const adminUpdateUser = catchAsync(async (req, res) => {
  const { id } = await validateRequestPayload(req.params, mongooseIdSchema);
  const payload = await validateRequestPayload(req.body, adminUpdateUserSchema);

  const admin = req.admin;
  if (!admin) throw new AppError("User not found", 401);

  // Same rule as signup: a phone belongs to one account. Phone has no unique
  // index, so it is checked here.
  if (
    payload.phone &&
    (await User.exists({ phone: payload.phone, _id: { $ne: id } }))
  ) {
    throw new AppError("An account with this phone already exists", 409);
  }

  // A taken email fails the unique index; the error handler reports it
  const updated = await User.findByIdAndUpdate(id, payload, {
    new: true,
    runValidators: true,
  });

  if (!updated) {
    throw new AppError("Oops! We couldn't update this profile. Try again.");
  }

  await AuditLog.create({
    admin: admin._id,
    user: updated._id,
    action: HttpMethod.PATCH,
    resourceType: "User",
    description: `Admin ${admin.email} updated user ${updated.email}`,
    url: req.originalUrl,
    requestPayload: payload,
  });

  // toJSON strips SENSITIVE_USER_FIELDS
  sendResponse(res, 200, "Profile updated", updated);
});

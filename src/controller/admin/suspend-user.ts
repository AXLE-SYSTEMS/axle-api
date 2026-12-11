import {
  AccountStatusEnum,
  AppError,
  HttpMethod,
  mongooseIdSchema,
  sendResponse,
  validateRequestPayload,
} from "@/common";
import { catchAsync } from "@/middleware";
import { AuditLog, User } from "@/model";

// Toggles a customer between ACTIVE and SUSPENDED in one atomic update.
// login and authGuard block suspended customers.
export const suspendUser = catchAsync(async (req, res) => {
  const { id } = await validateRequestPayload(req.params, mongooseIdSchema);

  const admin = req.admin;
  if (!admin) throw new AppError("User not found", 401);

  const updated = await User.findByIdAndUpdate(
    id,
    [
      {
        $set: {
          status: {
            $cond: [
              { $eq: ["$status", AccountStatusEnum.SUSPENDED] },
              AccountStatusEnum.ACTIVE,
              AccountStatusEnum.SUSPENDED,
            ],
          },
        },
      },
    ],
    { new: true },
  );

  if (!updated) {
    throw new AppError("Oops! We couldn't suspend profile. Try again.");
  }

  const action =
    updated.status === AccountStatusEnum.SUSPENDED
      ? "suspended"
      : "un-suspended";

  await AuditLog.create({
    admin: admin._id,
    user: updated._id,
    action: HttpMethod.PATCH,
    resourceType: "User",
    description: `Admin ${admin.email} ${action} user ${updated.email}`,
    url: req.originalUrl,
    requestPayload: req.params,
  });

  sendResponse(res, 200, `Profile ${action} successfully`, updated);
});

import {
  AdminRoleEnum,
  AppError,
  HttpMethod,
  mongooseIdSchema,
  sendResponse,
  validateRequestPayload,
} from "@/common";
import { catchAsync } from "@/middleware";
import { Admin, AuditLog } from "@/model";

// Deactivates a team member and ends their session (authGuard rejects
// deactivated admins).
export const deactivateTeam = catchAsync(async (req, res) => {
  const { id } = await validateRequestPayload(req.params, mongooseIdSchema);

  const actor = req.admin!;

  if (String(actor._id) === id) {
    throw new AppError("You can't deactivate your own account");
  }

  const target = await Admin.findById(id);

  if (!target) {
    throw new AppError("Team member not found", 404);
  }

  if (
    target.role === AdminRoleEnum.SUPER_ADMIN &&
    actor.role !== AdminRoleEnum.SUPER_ADMIN
  ) {
    throw new AppError("Only a super admin can deactivate a super admin", 403);
  }

  const deactivated = await Admin.findByIdAndUpdate(
    id,
    { isDeleted: true, jti: "" },
    { new: true },
  );

  if (!deactivated) {
    throw new AppError("Team member not found", 404);
  }

  await AuditLog.create({
    admin: actor._id,
    action: HttpMethod.DELETE,
    resourceType: "Team",
    description: `${actor.email} deactivated ${deactivated.email}`,
    url: req.originalUrl,
    // toObject strips the password, session id, 2FA secret and invite code
    responsePayload: deactivated.toObject(),
  });

  return sendResponse(res, 200, "Team member deactivated successfully");
});

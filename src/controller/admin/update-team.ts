import {
  AdminRoleEnum,
  AppError,
  HttpMethod,
  IS_DEVELOPMENT,
  isTeamEmail,
  mongooseIdSchema,
  sendResponse,
  updateTeamSchema,
  validateRequestPayload,
} from "@/common";
import { catchAsync } from "@/middleware";
import { Admin, AuditLog } from "@/model";

// Updates a team member's name, contact details or permissions.
export const updateTeam = catchAsync(async (req, res) => {
  const { id } = await validateRequestPayload(req.params, mongooseIdSchema);
  const payload = await validateRequestPayload(req.body, updateTeamSchema);

  const actor = req.admin!;
  const isSuperAdmin = actor.role === AdminRoleEnum.SUPER_ADMIN;

  const target = await Admin.findById(id);

  if (!target) {
    throw new AppError("Team member not found", 404);
  }

  if (target.role === AdminRoleEnum.SUPER_ADMIN && !isSuperAdmin) {
    throw new AppError("Only a super admin can update a super admin", 403);
  }

  // Accepting an invite applies the details cached with it, which would undo
  // this edit. Re-inviting refreshes those details instead.
  if (!target.invitation?.accepted) {
    throw new AppError(
      "This invite is still pending. Send the invite again with the new details.",
    );
  }

  // Same rule as invites: only a super admin can add or remove permissions
  // they don't hold themselves
  if (payload.permission && !isSuperAdmin) {
    const before = new Set(target.permission);
    const after = new Set<string>(payload.permission);
    const changed = [
      ...[...after].filter((p) => !before.has(p)),
      ...[...before].filter((p) => !after.has(p)),
    ];
    const notHeld = changed.filter((p) => !actor.permission.includes(p));

    if (notHeld.length > 0) {
      throw new AppError(
        `You can't change permissions you don't have: ${notHeld.join(", ")}`,
        403,
      );
    }
  }

  if (payload.email && !IS_DEVELOPMENT && !isTeamEmail(payload.email)) {
    throw new AppError("Nope! Onboarding Email not allowed!", 400);
  }

  // A duplicate email or phone is reported by the error handler (code 11000)
  const updated = await Admin.findByIdAndUpdate(id, payload, {
    new: true,
    runValidators: true,
  });

  if (!updated) {
    throw new AppError("Team member not found", 404);
  }

  await AuditLog.create({
    admin: actor._id,
    action: HttpMethod.PATCH,
    resourceType: "Team",
    description: `${actor.email} updated ${updated.email}`,
    url: req.originalUrl,
    requestPayload: payload,
    // toObject strips the password, session id, 2FA secret and invite code
    responsePayload: updated.toObject(),
  });

  return sendResponse(res, 200, "Team member updated", updated);
});

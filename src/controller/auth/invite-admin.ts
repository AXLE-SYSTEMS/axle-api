import {
  AccessTypeEnum,
  AdminRoleEnum,
  AppError,
  ENVIRONMENT,
  generateRandomString,
  getModel,
  HttpMethod,
  IS_DEVELOPMENT,
  isTeamEmail,
  onboardingInviteTemplate,
  onboardingSchema,
  sendResponse,
  setCache,
  validateRequestPayload,
  type IOnboardUser,
} from "@/common";
import { catchAsync } from "@/middleware";
import { AuditLog } from "@/model";
import { createJob } from "@/queue";

const INVITE_TTL_SECONDS = 60 * 60;

export const adminInviteLink = (token: string) => {
  if (!ENVIRONMENT.APP.ADMIN_URL) {
    throw new AppError("Admin invites are not configured (ADMIN_URL)", 500);
  }
  return `${ENVIRONMENT.APP.ADMIN_URL.replace(/\/+$/, "")}/onboarding/${encodeURIComponent(token)}`;
};

interface IAdminInvite {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  role: AdminRoleEnum;
  permission: string[];
}

// Creates (or refreshes) a pending admin and its 1-hour invite token. The
// invitee sets a password with the token via /auth/onboarding/complete.
// Shared by the invite route and src/scripts/invite-super-admin.ts.
export const createAdminInvite = async (invite: IAdminInvite) => {
  if (!IS_DEVELOPMENT && !isTeamEmail(invite.email)) {
    throw new AppError("Nope! Onboarding Email not allowed!", 400);
  }

  const AdminModel = getModel(AccessTypeEnum.ADMIN);

  const existing = await AdminModel.findOne({ email: invite.email }).select(
    "+isDeleted",
  );

  if (existing?.isDeleted) {
    throw new AppError("Account was deactivated", 400);
  }

  if (existing?.invitation?.accepted) {
    throw new AppError("Account already exist", 400);
  }

  const token = Buffer.from(
    JSON.stringify({
      firstName: invite.firstName,
      token: generateRandomString(32),
    }),
  ).toString("base64");

  const onboardUser: IOnboardUser = {
    ...invite,
    accessType: AccessTypeEnum.ADMIN,
  };
  await setCache(`ONBOARDING:${token}`, onboardUser, INVITE_TTL_SECONDS);

  // Re-invite: rotate the code so older links stop working. The new details in
  // the cache are applied when the invite is completed.
  if (existing) {
    const admin = await AdminModel.findByIdAndUpdate(
      existing._id,
      { "invitation.code": token },
      { new: true },
    );

    if (!admin) throw new AppError("Failed to invite admin", 400);
    return { admin, token, reinvited: true };
  }

  const admin = await AdminModel.create({
    ...invite,
    invitation: { code: token },
  });

  return { admin, token, reinvited: false };
};

// Invite an admin. Behind permissionGuard(READ_TEAM).
export const onboarding = catchAsync(async (req, res) => {
  const { firstName, lastName, phone, email, permission } =
    await validateRequestPayload(req.body, onboardingSchema);

  // Only admins exist in axle; the param mirrors Figur's /onboarding/:userType
  const userType = String(req.params.userType ?? "").toUpperCase();
  if (userType !== AccessTypeEnum.ADMIN) {
    throw new AppError("You are not allowed to invite this user", 400);
  }

  const inviter = req.admin!;

  // Only a super admin can grant permissions they don't hold themselves
  if (inviter.role !== AdminRoleEnum.SUPER_ADMIN) {
    const notHeld = permission.filter((p) => !inviter.permission.includes(p));
    if (notHeld.length > 0) {
      throw new AppError(
        `You can't grant permissions you don't have: ${notHeld.join(", ")}`,
        403,
      );
    }
  }

  // Fail before creating anything if links can't be built
  adminInviteLink("check");

  const { token, reinvited } = await createAdminInvite({
    firstName,
    lastName,
    phone,
    email,
    role: AdminRoleEnum.ADMIN,
    permission,
  });

  createJob({
    type: "SEND_EMAIL",
    priority: 1,
    to: email,
    subject: `${ENVIRONMENT.APP.NAME} admin invite`,
    template: onboardingInviteTemplate({
      name: firstName,
      link: adminInviteLink(token),
    }),
  });

  await AuditLog.create({
    actorType: AccessTypeEnum.ADMIN,
    admin: inviter._id,
    action: HttpMethod.POST,
    resourceType: "Admin",
    description: `${inviter.email} ${reinvited ? "re-invited" : "invited"} ${email} as Admin.`,
    url: req.originalUrl,
    requestPayload: { firstName, lastName, phone, email, permission },
  });

  sendResponse(
    res,
    200,
    reinvited ? "Admin re-invited successfully" : "Admin invited successfully",
  );
});

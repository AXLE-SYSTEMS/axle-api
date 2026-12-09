import {
  AccessTypeEnum,
  AppError,
  createHash,
  deleteCache,
  getModel,
  HttpMethod,
  onboardingChecker,
  onboardingCompleteSchema,
  sendResponse,
  validateRequestPayload,
} from "@/common";
import { catchAsync } from "@/middleware";
import { AuditLog } from "@/model";

// Completes an admin invite: the invitee sets their password with the invite token.
export const completeOnboarding = catchAsync(async (req, res) => {
  const { token, password } = await validateRequestPayload(
    req.body,
    onboardingCompleteSchema,
  );

  const { accessType: _accessType, ...onboardingData } =
    await onboardingChecker(token);

  const hashPassword = await createHash(password);

  // Only a pending, active invite without a password can be completed, so a
  // used link never resets a password
  const complete = await getModel(AccessTypeEnum.ADMIN).findOneAndUpdate(
    {
      "invitation.code": token,
      email: onboardingData.email,
      "invitation.accepted": { $ne: true },
      password: null,
      isDeleted: { $ne: true },
    },
    {
      ...onboardingData,
      "invitation.accepted": true,
      password: hashPassword,
    },
    { new: true },
  );

  await deleteCache(`ONBOARDING:${token}`);

  if (!complete) {
    throw new AppError(
      "This onboarding link is invalid or has already been used. Please log in.",
      400,
    );
  }

  await AuditLog.create({
    actorType: AccessTypeEnum.ADMIN,
    admin: complete._id,
    action: HttpMethod.POST,
    resourceType: "Admin",
    description: `Admin ${complete.email} completed onboarding.`,
    url: req.originalUrl,
  });

  sendResponse(res, 200, "You're in! Welcome aboard!");
});

import {
  AppError,
  ENVIRONMENT,
  HttpMethod,
  quickMessageTemplate,
  SelfieStatusEnum,
  selfieReviewSchema,
  sendResponse,
  validateRequestPayload,
  type IKycTypeSchema,
} from "@/common";
import { catchAsync } from "@/middleware";
import { AuditLog, User } from "@/model";
import { createJob } from "@/queue";

const OUTCOME = {
  [SelfieStatusEnum.APPROVED]: {
    action: "approved",
    label: "Approved",
    message: "Your selfie KYC is approved — go explore!",
  },
  [SelfieStatusEnum.REJECTED]: {
    action: "rejected",
    label: "Rejected",
    message: "Your selfie KYC was rejected. Please resubmit a clearer selfie.",
  },
};

// The admin compares the selfie with the photo from a verified ID
const hasIdPhoto = (identity?: IKycTypeSchema) =>
  !!identity?.completed &&
  !!(identity.details?.image || identity.details?.idUrl);

export const approveSelfie = catchAsync(async (req, res) => {
  const { id, status } = await validateRequestPayload(
    req.params,
    selfieReviewSchema,
  );

  const admin = req.admin;
  if (!admin) throw new AppError("User not found", 401);

  const user = await User.findById(id).select(
    "+kyc.bvn.details +kyc.nin.details +kyc.passport.details",
  );
  if (!user) throw new AppError("User not found");

  if (!user.kyc?.selfie?.details?.file) {
    throw new AppError("Selfie image is required before approval", 400);
  }

  const { bvn, nin, passport } = user.kyc;
  if (![bvn, nin, passport].some(hasIdPhoto)) {
    throw new AppError(
      "A verified BVN, NIN or passport with a photo is required before reviewing the selfie",
      400,
    );
  }

  const updated = await User.findByIdAndUpdate(
    user._id,
    {
      "kyc.selfie.completed": status === SelfieStatusEnum.APPROVED,
      "kyc.selfie.status": status,
    },
    { new: true },
  );
  if (!updated) {
    throw new AppError("Oops! We couldn't update selfie KYC. Try again.");
  }

  const outcome = OUTCOME[status];

  createJob({
    type: "SEND_EMAIL",
    to: updated.email,
    subject: `${ENVIRONMENT.APP.NAME} - Selfie KYC ${outcome.label}`,
    template: quickMessageTemplate({
      name: updated.firstName,
      message: outcome.message,
    }),
  });

  await AuditLog.create({
    admin: admin._id,
    user: updated._id,
    action: HttpMethod.PATCH,
    resourceType: "User",
    description: `Admin ${admin.email} ${outcome.action} selfie KYC for ${updated.email}`,
    url: req.originalUrl,
  });

  return sendResponse(res, 200, `Selfie KYC ${outcome.action}`);
});

import {
  AppError,
  decryptData,
  generateRandomCode,
  HttpMethod,
  mongooseIdSchema,
  sendResponse,
  uploadFile,
  validateRequestPayload,
} from "@/common";
import { catchAsync } from "@/middleware";
import { AuditLog, User } from "@/model";
import { dojahBVNLookup } from "@/provider";

// Re-fetches the BVN photo from Dojah when the upload after verification
// failed. Each call that reaches Dojah is a paid lookup.
export const backfillBvnImage = catchAsync(async (req, res) => {
  const { id } = await validateRequestPayload(req.params, mongooseIdSchema);

  const admin = req.admin;
  if (!admin) throw new AppError("User not found", 401);

  const user = await User.findById(id).select(
    "+kyc.bvn.details +kyc.bvn.identifier",
  );
  if (!user) throw new AppError("User not found");

  const bvn = user.kyc?.bvn;
  if (!bvn?.completed) {
    throw new AppError("BVN verification is not completed for this user", 400);
  }

  if (bvn.details?.image) {
    return sendResponse(res, 200, "BVN image already exists", {
      imageUrl: bvn.details.image,
    });
  }

  const decryptedBvn = bvn.identifier ? decryptData(bvn.identifier) : "";
  if (!decryptedBvn) {
    throw new AppError("BVN identifier not found for this user", 400);
  }

  const response = await dojahBVNLookup(decryptedBvn);
  if (response.error || !response.data?.image) {
    throw new AppError("Unable to retrieve BVN details", 404);
  }

  const imageUrl = await uploadFile(
    response.data.image,
    `bvn-${user._id}-${generateRandomCode(8)}`,
    "png",
  );

  await User.findByIdAndUpdate(user._id, {
    "kyc.bvn.details.image": imageUrl,
  });

  await AuditLog.create({
    admin: admin._id,
    user: user._id,
    action: HttpMethod.PATCH,
    resourceType: "User",
    description: `Admin ${admin.email} backfilled BVN image for ${user.email}`,
    url: req.originalUrl,
  });

  return sendResponse(res, 200, "BVN image updated successfully", {
    imageUrl,
  });
});

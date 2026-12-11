import {
  AppError,
  HttpMethod,
  mongooseIdSchema,
  safeDecryptData,
  sendResponse,
  validateRequestPayload,
  type IKycTypeSchema,
} from "@/common";
import { catchAsync } from "@/middleware";
import { AuditLog, User } from "@/model";

// Identifier, phone number and date of birth are stored encrypted
const decryptIdentity = (identity?: IKycTypeSchema) => {
  if (!identity) return;
  if (identity.identifier) {
    identity.identifier = safeDecryptData(identity.identifier);
  }
  if (identity.details?.phoneNumber) {
    identity.details.phoneNumber = safeDecryptData(identity.details.phoneNumber);
  }
  if (identity.details?.dateOfBirth) {
    identity.details.dateOfBirth = safeDecryptData(identity.details.dateOfBirth);
  }
};

// Full, decrypted KYC (BVN/NIN numbers included). Every view is audit logged.
export const userFullKyc = catchAsync(async (req, res) => {
  const { id } = await validateRequestPayload(req.params, mongooseIdSchema);

  const admin = req.admin;
  if (!admin) throw new AppError("User not found", 401);

  // lean() skips the toObject rules that would hide the KYC details
  const user = await User.findById(id)
    .select("email kyc")
    .schemaLevelProjections(false)
    .lean();

  if (!user) throw new AppError("User not found");

  const kyc = user.kyc;
  if (kyc) {
    decryptIdentity(kyc.bvn);
    decryptIdentity(kyc.nin);
    decryptIdentity(kyc.passport);

    const address = kyc.address?.details;
    if (address) {
      address.line1 = safeDecryptData(address.line1);
      if (address.line2) address.line2 = safeDecryptData(address.line2);
    }
  }

  await AuditLog.create({
    admin: admin._id,
    user: user._id,
    action: HttpMethod.GET,
    resourceType: "User",
    description: `Admin ${admin.email} viewed full KYC for ${user.email}`,
    url: req.originalUrl,
  });

  return sendResponse(res, 200, null, kyc ?? null);
});

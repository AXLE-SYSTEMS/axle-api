import {
  AppError,
  mongooseIdSchema,
  safeDecryptData,
  sendResponse,
  validateRequestPayload,
} from "@/common";
import { catchAsync } from "@/middleware";
import { User } from "@/model";

export const userById = catchAsync(async (req, res) => {
  const { id } = await validateRequestPayload(req.params, mongooseIdSchema);

  const user = await User.findById(id);
  if (!user) throw new AppError("User not found");

  // toObject() strips SENSITIVE_USER_FIELDS (BVN/NIN details, passcode...)
  const profile = user.toObject();

  const address = profile.kyc?.address?.details;
  if (address) {
    address.line1 = safeDecryptData(address.line1);
    if (address.line2) address.line2 = safeDecryptData(address.line2);
  }

  return sendResponse(res, 200, null, {
    ...profile,
    isDeleted: !!user.isDeleted,
  });
});

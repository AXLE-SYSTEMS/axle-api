import {
  AppError,
  HttpMethod,
  mongooseIdSchema,
  sendResponse,
  updateNotificationSchema,
  validateRequestPayload,
} from "@/common";
import { catchAsync } from "@/middleware";
import { AuditLog, Notification } from "@/model";

// Only the fields sent are changed, but `content` is replaced as a whole: the
// dashboard leaves a content field out to clear it.
export const updateNotification = catchAsync(async (req, res) => {
  const { id } = await validateRequestPayload(req.params, mongooseIdSchema);
  const payload = await validateRequestPayload(
    req.body,
    updateNotificationSchema,
  );

  const admin = req.admin!;

  const notification = await Notification.findByIdAndUpdate(id, payload, {
    new: true,
    runValidators: true,
  });

  if (!notification) throw new AppError("Notification not found", 404);

  await AuditLog.create({
    admin: admin._id,
    action: HttpMethod.PATCH,
    resourceType: "Notification",
    description: `${admin.email} updated notification "${notification.content?.title ?? id}"`,
    url: req.originalUrl,
    requestPayload: payload,
    responsePayload: notification.toObject(),
  });

  return sendResponse(
    res,
    200,
    "Notification updated successfully",
    notification,
  );
});

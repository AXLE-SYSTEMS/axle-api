import {
  AppError,
  HttpMethod,
  mongooseIdSchema,
  sendResponse,
  validateRequestPayload,
} from "@/common";
import { catchAsync } from "@/middleware";
import { AuditLog, Notification } from "@/model";

// Deletes for good; the audit log keeps a copy. To hide one instead, update it
// with `enabled: false`.
export const deleteNotification = catchAsync(async (req, res) => {
  const { id } = await validateRequestPayload(req.params, mongooseIdSchema);

  const admin = req.admin!;

  const notification = await Notification.findByIdAndDelete(id);

  if (!notification) throw new AppError("Notification not found", 404);

  await AuditLog.create({
    admin: admin._id,
    action: HttpMethod.DELETE,
    resourceType: "Notification",
    description: `${admin.email} deleted notification "${notification.content?.title ?? id}"`,
    url: req.originalUrl,
    responsePayload: notification.toObject(),
  });

  return sendResponse(res, 200, "Notification deleted successfully");
});

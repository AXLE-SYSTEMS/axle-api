import {
  createNotificationSchema,
  HttpMethod,
  sendResponse,
  validateRequestPayload,
} from "@/common";
import { catchAsync } from "@/middleware";
import { AuditLog, Notification } from "@/model";

export const createNotification = catchAsync(async (req, res) => {
  const payload = await validateRequestPayload(
    req.body,
    createNotificationSchema,
  );

  const admin = req.admin!;

  const notification = await Notification.create(payload);

  await AuditLog.create({
    admin: admin._id,
    action: HttpMethod.POST,
    resourceType: "Notification",
    description: `${admin.email} created notification "${notification.content?.title ?? notification._id}"`,
    url: req.originalUrl,
    requestPayload: payload,
    responsePayload: notification.toObject(),
  });

  return sendResponse(
    res,
    201,
    "Notification created successfully",
    notification,
  );
});

import { AccessTypeEnum, sendResponse } from "@/common";
import { catchAsync } from "@/middleware";
import { Notification } from "@/model";

// Newest first. Admins see every notification; anyone else only enabled ones.
export const getNotification = (accessType: AccessTypeEnum) =>
  catchAsync(async (_req, res) => {
    const notifications = await Notification.find(
      accessType === AccessTypeEnum.ADMIN ? {} : { enabled: true },
    ).sort({ createdAt: -1 });

    return sendResponse(res, 200, null, notifications);
  });

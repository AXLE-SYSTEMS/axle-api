import { z } from "zod";
import { DisplayEnum, DisplayModeEnum, DisplayTypeEnum } from "../enum";

const notificationFields = {
  enabled: z.boolean(),
  displayMode: z.enum(DisplayModeEnum),
  displayType: z.enum(DisplayTypeEnum),
  display: z.enum(DisplayEnum),
  content: z.object({
    title: z.string().trim().optional(),
    message: z.string().trim().optional(),
    imageUrl: z.url("Image must be a valid URL").optional(),
    actionUrl: z.string().trim().optional(),
    webActionUrl: z.string().trim().optional(),
    cta: z.string().trim().optional(),
  }),
};

export const createNotificationSchema = z.object({
  enabled: notificationFields.enabled.default(true),
  displayMode: notificationFields.displayMode.default(DisplayModeEnum.ALWAYS),
  displayType: notificationFields.displayType.default(DisplayTypeEnum.BANNER),
  display: notificationFields.display.default(DisplayEnum.IMAGE),
  content: notificationFields.content,
});

// No defaults here: .partial() still applies them, so editing only the text
// would switch a disabled notification back on.
export const updateNotificationSchema = z
  .object(notificationFields)
  .partial()
  .refine((data) => Object.keys(data).length > 0, "Nothing to update");

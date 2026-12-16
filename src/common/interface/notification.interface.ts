import type { Document } from "mongoose";
import type { DisplayEnum, DisplayModeEnum, DisplayTypeEnum } from "../enum";

// An in-app announcement managed by admins (/admin/notification). Not a push
// notification: clients fetch the enabled ones and decide when to show them.
export interface INotification extends Document {
  enabled: boolean;
  displayMode: DisplayModeEnum;
  displayType: DisplayTypeEnum;
  display: DisplayEnum;
  content: {
    title?: string;
    message?: string;
    imageUrl?: string;
    actionUrl?: string;
    webActionUrl?: string;
    cta?: string;
  };
  createdAt: Date;
  updatedAt: Date;
}

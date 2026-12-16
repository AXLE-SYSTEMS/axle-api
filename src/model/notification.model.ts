import { Schema, model, type Model } from "mongoose";
import {
  DisplayEnum,
  DisplayModeEnum,
  DisplayTypeEnum,
  type INotification,
} from "../common";

const NotificationSchema = new Schema<INotification>(
  {
    enabled: { type: Boolean, default: true },
    displayMode: {
      type: String,
      enum: Object.values(DisplayModeEnum),
      default: DisplayModeEnum.ALWAYS,
    },
    displayType: {
      type: String,
      enum: Object.values(DisplayTypeEnum),
      default: DisplayTypeEnum.BANNER,
    },
    display: {
      type: String,
      enum: Object.values(DisplayEnum),
      default: DisplayEnum.IMAGE,
    },
    content: {
      title: String,
      message: String,
      imageUrl: String,
      actionUrl: String,
      webActionUrl: String,
      cta: String,
    },
  },
  { timestamps: true },
);

export const Notification: Model<INotification> = model<INotification>(
  "Notification",
  NotificationSchema,
);

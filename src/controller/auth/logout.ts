import { clearToken, getModel, sendResponse, type AccessTypeEnum } from "@/common";
import { catchAsync } from "@/middleware";

export const logout = (accessType: AccessTypeEnum) =>
  catchAsync(async (req, res) => {
    // clear token
    clearToken(req, res, accessType);

    // An empty jti invalidates every token issued for this session
    await getModel(accessType).findByIdAndUpdate(
      req.user!._id,
      { jti: "" },
      { new: true },
    );

    sendResponse(res, 200, "You are logged out");
  });

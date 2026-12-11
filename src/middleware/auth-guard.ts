import {
  AccessTypeEnum,
  AccountStatusEnum,
  AppError,
  clearToken,
  ENVIRONMENT,
  getCache,
  getModel,
  setCache,
  tokenPair,
  verifyToken,
  type IAdmin,
  type TUser,
} from "@/common";
import { isAfter } from "date-fns";
import type { Request, Response } from "express";
import { catchAsync } from "./catch-async";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: TUser;
      // Set by authGuard(AccessTypeEnum.ADMIN)
      admin?: IAdmin;
      meta?: Record<string, any>;
      "x-access-time"?: number;
    }
  }
}

// An admin idle for longer than this must pass 2FA again
const ADMIN_IDLE_SECONDS = 30 * 60;
const adminIdleKey = (adminId: unknown) => `ADMIN_IDLE:${String(adminId)}`;

// Start or extend the admin's activity window (also called after a 2FA verify)
export const touchAdminSession = (adminId: unknown) =>
  setCache(adminIdleKey(adminId), Date.now(), ADMIN_IDLE_SECONDS);

const clear = async (
  req: Request,
  res: Response,
  accessType: AccessTypeEnum,
  user?: TUser | IAdmin,
) => {
  // clear token
  clearToken(req, res, accessType);
  await getModel(accessType).findByIdAndUpdate(
    user!._id,
    { jti: "" },
    { new: true },
  );
};

// Admin-only session rules. Routes under /2fa/ are where the admin satisfies
// the 2FA rules, and /logout must work for an unverified or idle admin, so
// both skip them.
const skipsAdmin2fa = (path: string) =>
  path.startsWith("/2fa/") || path === "/logout";

const adminSessionCheck = async (
  req: Request,
  res: Response,
  admin: IAdmin,
) => {
  if (admin.isDeleted) {
    await clear(req, res, AccessTypeEnum.ADMIN, admin);
    throw new AppError("Account deactivated. Please contact support", 401);
  }

  if (skipsAdmin2fa(req.path)) return;

  // Every login must be followed by a successful 2FA verification...
  const { verificationTime } = admin.twoFA ?? {};
  const verifiedSinceLogin =
    !!verificationTime &&
    !!admin.lastLogin &&
    !isAfter(admin.lastLogin, verificationTime);

  // ...and again after a stretch of inactivity
  const recentlyActive = !!(await getCache(adminIdleKey(admin._id)));

  if (!verifiedSinceLogin || !recentlyActive) {
    throw new AppError("2FA verification is required", 403, {
      type: "2FA_REQUIRED",
    });
  }

  await touchAdminSession(admin._id);
};

export const authGuard = (accessType: AccessTypeEnum) =>
  catchAsync(async (req, res, next) => {
    const ATN = ENVIRONMENT.JWT[accessType].ACCESS_TOKEN_NAME! as string;
    const ATS = ENVIRONMENT.JWT[accessType].ACCESS_TOKEN_SECRET! as string;
    const RTN = ENVIRONMENT.JWT[accessType].REFRESH_TOKEN_NAME! as string;
    const RTS = ENVIRONMENT.JWT[accessType].REFRESH_TOKEN_SECRET! as string;

    // Get token from header or cookie
    const accessToken = req.headers[ATN] || req.cookies[ATN];
    const refreshToken = req.headers[RTN] || req.cookies[RTN];

    // Decode both of them
    const verifiedAccessToken = await verifyToken(accessToken, ATS);
    const verifiedRefreshToken = await verifyToken(refreshToken, RTS);

    if (!verifiedRefreshToken) {
      clearToken(req, res, accessType);
      throw new AppError("Invalid token. Please log in", 401);
    }

    const user = await getModel(accessType)
      .findById(verifiedRefreshToken?.id)
      .schemaLevelProjections(false);

    if (!user) {
      throw new AppError("Expired session", 401);
    }

    // Make further checks
    if (verifiedRefreshToken?.jti !== user?.jti) {
      clear(req, res, accessType, user as TUser);
      throw new AppError("Invalid token. Session expired", 401);
    }

    // Customers deactivated or suspended by an admin lose their session
    if (accessType === AccessTypeEnum.USER) {
      const customer = user as TUser;
      if (customer.isDeleted) {
        await clear(req, res, accessType, customer);
        throw new AppError("Account deactivated. Please contact support", 401);
      }
      if (customer.status === AccountStatusEnum.SUSPENDED) {
        await clear(req, res, accessType, customer);
        throw new AppError(
          "Your account has been suspended. Contact Support",
          401,
        );
      }
    }

    if (accessType === AccessTypeEnum.ADMIN) {
      const admin = user as unknown as IAdmin;
      await adminSessionCheck(req, res, admin);
      req.admin = admin;
    }

    // attach user to request
    req.user = user as TUser;

    req.meta = {
      deviceIdInfo: req.headers["device-info"]?.toString() || "",
      appVersion: req.headers["app-version"]?.toString() || "",
      buildNumber: req.headers["build-number"]?.toString() || "",
      deviceBrand: req.headers["device-brand"]?.toString() || "",
      deviceModel: req.headers["device-model"]?.toString() || "",
      deviceOsVersion: req.headers["device-os-version"]?.toString() || "",
      deviceOs: req.headers["device-os"]?.toString() || "",
    };

    // check if access token has expired
    if (!verifiedAccessToken) {
      await tokenPair(req, res, { id: String(user._id) }, accessType);
    }

    next();
  });

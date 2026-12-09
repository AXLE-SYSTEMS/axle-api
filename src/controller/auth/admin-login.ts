import {
  AccessTypeEnum,
  adminLoginSchema,
  AppError,
  buildRequestMeta,
  compareHash,
  encryptData,
  ENVIRONMENT,
  formatDevice,
  formatLocation,
  generateOtpQrCode,
  generateTotpSecret,
  getModel,
  HttpMethod,
  loginLockedTemplate,
  sendResponse,
  SENSITIVE_ADMIN_FIELDS,
  tokenPair,
  TwoFactorTypeEnum,
  validateRequestPayload,
  zonedTime,
} from "@/common";
import {
  AUTH_WINDOW_MINUTES,
  catchAsync,
  clearAuthAttempts,
  LOGIN_MAX_ATTEMPTS,
  RateScope,
  recordAuthFailure,
} from "@/middleware";
import { AuditLog } from "@/model";
import { createJob } from "@/queue";
import { format } from "date-fns";

// Password login for admins. Customers use passcode login (./login.ts).
export const adminLogin = (accessType: AccessTypeEnum.ADMIN) =>
  catchAsync(async (req, res) => {
    const { email, password } = await validateRequestPayload(
      req.body,
      adminLoginSchema,
    );

    // Login is a public route (no authGuard), so populate meta here.
    req.meta = buildRequestMeta(req);
    const ip = req.meta.ip;

    const admin = await getModel(accessType)
      .findOne({ email })
      .select(SENSITIVE_ADMIN_FIELDS);

    // Same error for unknown email and wrong password so the response doesn't
    // reveal which accounts exist. `password` is null until the invite is accepted.
    if (
      !admin ||
      !admin.password ||
      !(await compareHash(password, admin.password))
    ) {
      const failCount = await recordAuthFailure({
        scope: RateScope.LOGIN,
        email,
        ip,
      });

      // The attempt that trips the block also runs the controller (the limiter
      // only blocks subsequent ones), so this fires exactly once per lockout.
      if (admin && failCount >= LOGIN_MAX_ATTEMPTS) {
        createJob({
          type: "SEND_EMAIL",
          to: admin.email,
          subject: `Your ${ENVIRONMENT.APP.NAME} account has been temporarily locked`,
          template: loginLockedTemplate({
            name: admin.firstName,
            attempts: LOGIN_MAX_ATTEMPTS,
            minutes: AUTH_WINDOW_MINUTES,
            device: formatDevice(req.meta),
            location: formatLocation(req.meta),
            time: `${format(zonedTime(new Date()), "MMM d, yyyy 'at' h:mm a")} (WAT)`,
          }),
        });
      }

      throw new AppError("Invalid credentials", 400);
    }

    if (admin.isDeleted) {
      throw new AppError("Account deactivated. Please contact support", 401);
    }

    await clearAuthAttempts(RateScope.LOGIN, email);

    // Until 2FA is activated (first successful /2fa/verify), every login issues
    // a fresh secret for the admin to scan into their authenticator app.
    const { type = TwoFactorTypeEnum.APP, active = false } = admin.twoFA ?? {};
    const newSecret = active ? undefined : generateTotpSecret();

    const jti = await tokenPair(
      req,
      res,
      {
        id: String(admin._id),
        role: admin.role,
        permission: admin.permission,
      },
      accessType,
    );

    const updatedAdmin = await getModel(accessType).findByIdAndUpdate(
      admin._id,
      {
        jti,
        lastLogin: new Date(),
        ...(newSecret && { "twoFA.secret": encryptData(newSecret) }),
      },
      { new: true },
    );

    if (!updatedAdmin) {
      throw new AppError("Invalid login process", 400);
    }

    await AuditLog.create({
      actorType: AccessTypeEnum.ADMIN,
      admin: updatedAdmin._id,
      url: req.originalUrl,
      action: HttpMethod.POST,
      resourceType: "Admin",
      description: `Admin ${updatedAdmin.email} logged in.`,
    });

    // The session is usable only after /2fa/verify (enforced by authGuard),
    // which also returns the admin's profile.
    sendResponse(res, 200, "Login successful", {
      twoFA: newSecret
        ? {
            type,
            active,
            secret: newSecret,
            qrCode: await generateOtpQrCode(newSecret, updatedAdmin.email),
          }
        : { type, active },
    });
  });

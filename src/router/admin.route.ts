import { AccessTypeEnum, AdminPermissionEnum } from "@/common";
import {
  adminLogin,
  completeOnboarding,
  onboarding,
  resetPassword,
  verify2fa,
} from "@/controller";
import {
  authGuard,
  LOGIN_MAX_ATTEMPTS,
  permissionGuard,
  rateLimitAuth,
  RateScope,
} from "@/middleware";
import { Router } from "express";

const router = Router();

const access = AccessTypeEnum.ADMIN;

router.post("/auth/login", rateLimitAuth(RateScope.LOGIN, LOGIN_MAX_ATTEMPTS), adminLogin(access));
router.post("/auth/reset-password", resetPassword(access));
router.post("/auth/onboarding/complete", completeOnboarding);

// Any route below this middleware will be protected
router.use(authGuard(access));
// 2FA
router.post("/2fa/verify", verify2fa(access));

// Team
router.post("/onboarding/:userType", permissionGuard(AdminPermissionEnum.READ_TEAM), onboarding);

export { router as adminRouter };

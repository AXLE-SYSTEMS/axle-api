import { AccessTypeEnum, AdminPermissionEnum } from "@/common";
import {
  adminCreateCard,
  adminLogin,
  adminUpdateUser,
  approveSelfie,
  backfillBvnImage,
  cardBalance,
  changePassword,
  completeOnboarding,
  createNotification,
  createPermission,
  deactivateTeam,
  deactivateUser,
  deleteNotification,
  getCards,
  getNotification,
  getPermission,
  getTransactions,
  logout,
  onboarding,
  resetPassword,
  suspendUser,
  team,
  updateNotification,
  updateTeam,
  userById,
  userFullKyc,
  users,
  verify2fa,
} from "@/controller";
import { currentUser } from "@/controller/user";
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

router.get("/logout", logout(access));

// Users
router.get("/me", currentUser(access));
router.patch("/change-password", changePassword(access));
router.post("/users", permissionGuard(AdminPermissionEnum.READ_USER), users);
router.get("/user/:id", permissionGuard(AdminPermissionEnum.READ_USER), userById);
router.get("/user/bvn-image/:id", permissionGuard(AdminPermissionEnum.UPDATE_USER), backfillBvnImage);
router.get("/user/selfie/approve/:id/:status", permissionGuard(AdminPermissionEnum.UPDATE_USER), approveSelfie);
router.patch("/user/update/:id", permissionGuard(AdminPermissionEnum.UPDATE_USER), adminUpdateUser);
router.get("/user/suspend/:id", permissionGuard(AdminPermissionEnum.UPDATE_USER), suspendUser);
router.get("/user/deactivate/:id", permissionGuard(AdminPermissionEnum.UPDATE_USER), deactivateUser);
router.get("/user/full-kyc/:id", permissionGuard(AdminPermissionEnum.READ_KYC), userFullKyc);

// Transactions
router.post("/transactions", permissionGuard(AdminPermissionEnum.READ_TRANSACTION), getTransactions(access));

// Card
router.post("/cards", permissionGuard(AdminPermissionEnum.READ_CARD), getCards);
router.get("/card/balance/:cardId", permissionGuard(AdminPermissionEnum.READ_CARD), cardBalance);
router.post("/card/create", permissionGuard(AdminPermissionEnum.UPDATE_CARD), adminCreateCard);

// Team
router.post("/onboarding/:userType", permissionGuard(AdminPermissionEnum.READ_TEAM), onboarding);
router.post("/team", permissionGuard(AdminPermissionEnum.READ_TEAM), team);
router.delete("/team/:id", permissionGuard(AdminPermissionEnum.READ_TEAM), deactivateTeam);
router.patch("/team/:id", permissionGuard(AdminPermissionEnum.READ_TEAM), updateTeam);

// Permission
router.post("/permission", permissionGuard(AdminPermissionEnum.UPDATE_PERMISSION), createPermission);
router.get("/permission", permissionGuard(AdminPermissionEnum.UPDATE_PERMISSION), getPermission);

// Notification
router.post("/notification", permissionGuard(AdminPermissionEnum.READ_NOTIFICATION), createNotification);
router.get("/notification", permissionGuard(AdminPermissionEnum.READ_NOTIFICATION), getNotification(access));
router.patch("/notification/:id", permissionGuard(AdminPermissionEnum.READ_NOTIFICATION), updateNotification);
router.delete("/notification/:id", permissionGuard(AdminPermissionEnum.READ_NOTIFICATION), deleteNotification);

export { router as adminRouter };

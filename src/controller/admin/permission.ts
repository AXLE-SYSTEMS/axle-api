import {
  AppError,
  cacheKey,
  createPermissionSchema,
  getCache,
  HttpMethod,
  sendResponse,
  setCache,
  validateRequestPayload,
  type IPermission,
} from "@/common";
import { catchAsync } from "@/middleware";
import { AuditLog, Permission } from "@/model";

const loadPermissions = () => Permission.find().sort({ name: 1 }).lean();

// Adds an entry to the permission catalog. Names must be AdminPermissionEnum
// values: those are the only permissions admins can be given and that
// permissionGuard checks. A duplicate name is reported by the error handler.
export const createPermission = catchAsync(async (req, res) => {
  const payload = await validateRequestPayload(
    req.body,
    createPermissionSchema,
  );

  const admin = req.admin!;

  const created = await Permission.create(payload);

  if (!created) throw new AppError("Failed to create permission", 500);

  const allPermissions = await loadPermissions();

  await setCache(cacheKey.PERMISSION, allPermissions);

  await AuditLog.create({
    admin: admin._id,
    action: HttpMethod.POST,
    resourceType: "Permission",
    description: `Admin ${admin.email} created permission "${created.name}"`,
    url: req.originalUrl,
    requestPayload: payload,
    responsePayload: created.toObject(),
  });

  return sendResponse(
    res,
    201,
    "Permission created successfully",
    allPermissions,
  );
});

export const getPermission = catchAsync(async (_req, res) => {
  const cached = await getCache<IPermission[]>(cacheKey.PERMISSION);

  if (cached?.length) return sendResponse(res, 200, null, cached);

  const permissions = await loadPermissions();

  await setCache(cacheKey.PERMISSION, permissions);

  return sendResponse(res, 200, null, permissions);
});

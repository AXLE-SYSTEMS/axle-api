import { z } from "zod";
import {
  AdminPermissionEnum,
  AdminPermissionGroupEnum,
  OtpContextEnum,
  SelfieStatusEnum,
  TwoFactorTypeEnum,
} from "../enum";

const nameRegex = /^[a-zA-Z][a-zA-Z' -]*$/;

// Normalize first: in zod v4, z.email().trim() checks the format before trimming
const emailSchema = (message = "Invalid email address") =>
  z.string().trim().toLowerCase().pipe(z.email(message));

export const passwordSchema = z
  .string()
  .trim()
  .min(6, "Password must be at least 6 characters")
  .max(50, "Password must be less than 50 characters");

// Password-based login (admins). Customers log in with a passcode via loginSchema.
export const adminLoginSchema = z.object({
  email: emailSchema(),
  password: passwordSchema,
});

export const resetPasswordSchema = z.object({
  finalizer: z.string().trim().max(12),
  context: z.enum(OtpContextEnum),
  password: passwordSchema,
});

// Admin invite. Names are required here (Figur made them optional for merchants).
export const onboardingSchema = z
  .object({
    firstName: z
      .string()
      .trim()
      .min(1, "First name is required")
      .regex(nameRegex, "First name must contain only letters"),
    lastName: z
      .string()
      .trim()
      .min(1, "Last name is required")
      .regex(nameRegex, "Last name must contain only letters"),
    phone: z
      .string()
      .trim()
      .regex(
        /^(070|080|081|090|091)\d{8}$/,
        "Phone number should start with 070, 080, 081, 090, or 091 and be followed by 8 digits.",
      ),
    email: emailSchema(),
    permission: z.array(z.enum(AdminPermissionEnum)).default([]),
  })
  .strip();

export const verify2faSchema = z.object({
  twoFactorType: z.enum(TwoFactorTypeEnum).default(TwoFactorTypeEnum.APP),
  token: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Code must be exactly 6 digits"),
});

export const onboardingCompleteSchema = z
  .object({
    token: z.string().trim().min(1, "Token is required"),
    password: passwordSchema,
  })
  .strip();

export const changePasswordSchema = z
  .object({
    password: passwordSchema,
    oldPassword: z.string().min(1, "Current password is required"),
  })
  .strip();

export const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[0-9a-fA-F]{24}$/, "Invalid id");

export const mongooseIdSchema = z.object({ id: objectIdSchema });

// Only a final decision is accepted. Setting NOT_SUBMITTED or PENDING would let
// the user re-upload as a first submission and pay their referrer again.
export const selfieReviewSchema = z.object({
  id: objectIdSchema,
  status: z.enum([SelfieStatusEnum.APPROVED, SelfieStatusEnum.REJECTED]),
});

// Same rules as signupSchema. Figur's restrictedServices is left out: axle has
// no per-service restriction guard yet.
export const adminUpdateUserSchema = z
  .object({
    firstName: z.string().trim().min(2, "First name is too short"),
    middleName: z.string().trim().min(2, "Middle name is too short"),
    lastName: z.string().trim().min(2, "Last name is too short"),
    email: emailSchema(),
    phone: z
      .string()
      .trim()
      .min(7, "Phone number is too short")
      .regex(/^\d+$/, "Phone must contain only numbers"),
    dialCode: z
      .string()
      .trim()
      .regex(/^\+\d{1,4}$/, "Dial code must look like +234"),
  })
  .partial()
  .strip()
  .refine((data) => Object.keys(data).length > 0, "Nothing to update");

// PATCH /admin/team/:id. Same rules as the invite, but without the invite's
// `permission` default: a missing list must not wipe the member's permissions.
export const updateTeamSchema = onboardingSchema
  .omit({ permission: true })
  .extend({ permission: z.array(z.enum(AdminPermissionEnum)) })
  .partial()
  .strip()
  .refine((data) => Object.keys(data).length > 0, "Nothing to update");

export const createPermissionSchema = z
  .object({
    name: z.enum(AdminPermissionEnum),
    group: z.enum(AdminPermissionGroupEnum),
    default: z.boolean().optional(),
    unassignable: z.boolean().optional(),
    description: z
      .string()
      .trim()
      .min(3, "Description must be at least 3 characters")
      .max(255, "Description must not exceed 255 characters"),
  })
  .strip();

import { z } from "zod";
import {
  AdminPermissionEnum,
  OtpContextEnum,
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

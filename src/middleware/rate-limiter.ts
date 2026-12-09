import { AppError, deleteCache, getCache, incrCache } from "@/common";
import type { Request } from "express";
import { catchAsync } from "./catch-async";

const WINDOW_SECONDS = 15 * 60;

// Failures allowed per email before a login is blocked, and how long the block
// lasts. Shared by the login routes (limiter) and the controller (lockout
// alert) so the two never drift apart.
export const LOGIN_MAX_ATTEMPTS = 10;
export const AUTH_WINDOW_MINUTES = WINDOW_SECONDS / 60;

export const RateScope = {
  LOGIN: "LOGIN",
  // Keyed by admin id, not email
  TWO_FA: "TWO_FA",
} as const;

export const TWO_FA_MAX_ATTEMPTS = 5;

const authAttemptKey = (scope: string, email: string) =>
  `RL:${scope}:${email.toLowerCase().trim()}`;

const ipAttemptKey = (scope: string, ip: string) => `RL:${scope}:IP:${ip}`;

// `trust proxy` is enabled in main.ts, so req.ip resolves the real client IP.
export const clientIp = (req: Request): string => req.ip ?? "";

/**
 * Check-only auth rate limiter. Blocks once EITHER the per-email failure
 * counter reaches `max` OR the per-IP failure counter reaches `ipMax` for this
 * scope. Controllers increment on failed attempts (recordAuthFailure) and clear
 * the email counter on success (clearAuthAttempts); the IP counter is sticky
 * through the window so a valid login can't reset an IP's spray budget.
 * Fixed 15-minute window.
 *
 * The per-IP limit guards against email-spraying from a single source; keep
 * `ipMax` well above `max` so shared/NAT IPs with many legitimate users don't
 * trip it. The per-email limit guards a single account.
 */
export const rateLimitAuth = (scope: string, max: number, ipMax = max * 5) =>
  catchAsync(async (req, _res, next) => {
    const ip = clientIp(req);
    if (ip) {
      const ipCount = (await getCache<number>(ipAttemptKey(scope, ip))) ?? 0;
      if (ipCount >= ipMax) {
        throw new AppError("Too many attempts. Try again later.", 429);
      }
    }

    const email = req.body?.email;
    if (typeof email === "string" && email) {
      const count = (await getCache<number>(authAttemptKey(scope, email))) ?? 0;
      if (count >= max) {
        throw new AppError("Too many attempts. Try again later.", 429);
      }
    }

    next();
  });

// In-controller variant of rateLimitAuth for keys not in the body (e.g. the
// signed-in admin's id on /2fa/verify).
export const assertAuthNotLocked = async (
  scope: string,
  key: string,
  max: number,
) => {
  const count = (await getCache<number>(authAttemptKey(scope, key))) ?? 0;
  if (count >= max) {
    throw new AppError("Too many attempts. Try again later.", 429);
  }
};

interface AuthFailure {
  scope: string;
  email?: string;
  ip?: string;
}

// Increment failure counters for a scope on a failed attempt. Bumps the
// per-email counter (when an email is present) and the per-IP counter (when an
// ip is present); either one can trip the corresponding limiter. Returns the
// new per-email failure count so callers can detect the attempt that trips the
// block (e.g. to send a one-time lockout alert).
export const recordAuthFailure = async ({ scope, email, ip }: AuthFailure) => {
  const [emailCount] = await Promise.all([
    email
      ? incrCache(authAttemptKey(scope, email), WINDOW_SECONDS)
      : Promise.resolve(0),
    ip ? incrCache(ipAttemptKey(scope, ip), WINDOW_SECONDS) : Promise.resolve(0),
  ]);

  return emailCount;
};

// Reset the per-email failure counter on successful auth. The per-IP counter is
// intentionally left to expire on its own so a valid login can't clear it.
export const clearAuthAttempts = async (scope: string, email: string) =>
  deleteCache(authAttemptKey(scope, email));

import * as OTPAuth from "otpauth";
import qrcode from "qrcode";
import { ENVIRONMENT } from "../config";

// Authenticator-app (TOTP) 2FA for admins.

export const generateTotpSecret = () => new OTPAuth.Secret({ size: 20 }).base32;

const totpBase = (secret: string, label: string) =>
  new OTPAuth.TOTP({
    issuer: ENVIRONMENT.APP.NAME,
    label,
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secret),
  });

// QR code (data URL) the admin scans into their authenticator app
export const generateOtpQrCode = (secret: string, label: string) =>
  qrcode.toDataURL(totpBase(secret, label).toString());

// Accepts the current code and one step either side, to allow for clock drift
export const validateTotpCode = (secret: string, token: string) => {
  if (!secret) return false;
  return totpBase(secret, "verify").validate({ token, window: 1 }) !== null;
};

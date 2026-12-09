import type { Request } from "express";

// Device + network context from request headers. `trust proxy` is enabled in
// main.ts, so req.ip resolves the real client IP.
export const buildRequestMeta = (req: Request) => ({
  ip: req.ip ?? "",
  // City/country resolved at Cloudflare's edge (needs the "Add visitor location
  // headers" managed transform enabled). IP-derived, so imperfect on mobile.
  city: req.headers["cf-ipcity"]?.toString() || "",
  country: req.headers["cf-ipcountry"]?.toString() || "",
  deviceIdInfo: req.headers["device-info"]?.toString() || "",
  deviceId: req.headers["device-id"]?.toString() || "",
  appVersion: req.headers["app-version"]?.toString() || "",
  buildNumber: req.headers["build-number"]?.toString() || "",
  deviceBrand: req.headers["device-brand"]?.toString() || "",
  deviceModel: req.headers["device-model"]?.toString() || "",
  deviceOsVersion: req.headers["device-os-version"]?.toString() || "",
  deviceOs: req.headers["device-os"]?.toString() || "",
});

// Human-readable device string, e.g. "Apple iPhone 15 (iOS 17.4)".
export const formatDevice = (meta?: Record<string, any>): string => {
  if (!meta) return "Unknown device";

  const model = [meta.deviceBrand, meta.deviceModel].filter(Boolean).join(" ");
  const os = [meta.deviceOs, meta.deviceOsVersion].filter(Boolean).join(" ");

  const label = [model, os && `(${os})`].filter(Boolean).join(" ");
  return label || "Unknown device";
};

// Human-readable location from the Cloudflare edge headers, e.g. "Lagos, NG".
// "XX" (unknown) and "T1" (Tor) country codes are treated as absent.
export const formatLocation = (meta?: Record<string, any>): string => {
  if (!meta) return "Unknown location";

  const country =
    meta.country && !["XX", "T1"].includes(meta.country) ? meta.country : "";

  const label = [meta.city, country].filter(Boolean).join(", ");
  return label || "Unknown location";
};

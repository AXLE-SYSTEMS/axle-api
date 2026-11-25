import * as winston from "winston";
import stripAnsi from "strip-ansi";

export const logger = winston.createLogger({
  level: "info",
  format: winston.format.combine(
    winston.format.timestamp({ format: "YYYY-MM-DD HH:mm:ss" }),
    winston.format.printf(({ timestamp, level, message }) => {
      const logEntry = `${timestamp} ${level}: ${stripAnsi(String(message ?? ""))}`;

      return logEntry;
    }),
  ),
  transports: [new winston.transports.Console()],
});

// Central place to surface operational errors (provider failures, stuck
// money flows). Axle has no external error tracker yet, so this logs; swap the
// body for one when it exists and every call site benefits.
export const reportAppError = (
  error: unknown,
  message: string,
  level: string = "SYSTEM",
  context?: Record<string, unknown>,
) => {
  const detail =
    error instanceof Error ? error.message : error ? JSON.stringify(error) : "";
  const ctx = context ? ` | context: ${JSON.stringify(context)}` : "";

  logger.error(`[${level}] ${message}${detail ? ` | ${detail}` : ""}${ctx}`);
};

export const stream = {
  write: (message: string) => {
    logger.info(message.trim());
  },
};
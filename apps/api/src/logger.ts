import pino from "pino";
import { env } from "./env";

const usePretty = env.LOG_PRETTY ?? env.NODE_ENV !== "production";

export const logger = pino({
  level: env.LOG_LEVEL,
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "password",
      "passwordHash",
      "rawHtml",
      "*.rawHtml",
      "candidateName",
      "rollNumber",
      "dob",
      "email",
      "sourceUrl",
      "*.sourceUrl",
      "canonicalUrl",
      "*.canonicalUrl",
      "siblingUrl",
      "url",
      "DATABASE_URL",
      "BETTER_AUTH_SECRET",
      "CAPTURE_ENCRYPTION_KEY",
      "CANDIDATE_HMAC_SECRET",
    ],
    censor: "[REDACTED]",
  },
  ...(usePretty
    ? {
        transport: {
          target: "pino-pretty",
          options: {
            colorize: true,
            translateTime: "SYS:standard",
            ignore: "pid,hostname",
          },
        },
      }
    : {}),
});

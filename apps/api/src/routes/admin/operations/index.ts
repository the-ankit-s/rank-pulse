import { Hono } from "hono";
import type { AuthVariables } from "../../../middleware/rbac";
import { adminAlertsRouter } from "./alerts";
import { adminAuditLogsRouter } from "./audit-logs";
import { adminBroadcastsRouter } from "./broadcasts";
import { adminDataTablesRouter } from "./data-tables";
import { adminDlqRouter } from "./dlq";
import { adminFetchQueueRouter } from "./fetch-queue";
import { adminOverviewRouter } from "./overview";
import { adminQuarantineRouter } from "./quarantine";
import { adminRuntimeSettingsRouter } from "./runtime-settings";

export const adminOperationsRouter = new Hono<{ Variables: AuthVariables }>()
  .route("/", adminFetchQueueRouter)
  .route("/", adminDlqRouter)
  .route("/", adminAlertsRouter)
  .route("/", adminRuntimeSettingsRouter)
  .route("/", adminOverviewRouter)
  .route("/", adminQuarantineRouter)
  .route("/", adminDataTablesRouter)
  .route("/", adminBroadcastsRouter)
  .route("/", adminAuditLogsRouter);

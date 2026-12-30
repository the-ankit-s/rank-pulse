import { Hono } from "hono";
import type { AuthVariables } from "../../../middleware/rbac";
import { adminParserFailedCapturesRouter } from "./failed-captures";
import { adminParserPresetsAndVariantsRouter } from "./presets-and-variants";
import { adminParserVersionsAndSandboxRouter } from "./versions-and-sandbox";

export { type FixtureResult, runParserFixtureSuite } from "./fixture-suite";

export const adminParserRouter = new Hono<{ Variables: AuthVariables }>()
  .route("/", adminParserPresetsAndVariantsRouter)
  .route("/", adminParserVersionsAndSandboxRouter)
  .route("/", adminParserFailedCapturesRouter);

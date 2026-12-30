import { Hono } from "hono";
import type { AuthVariables } from "../../middleware/rbac";
import { adminCandidatesRouter } from "./candidates";
import { adminExamBlueprintsRouter } from "./exam-blueprints";
import { adminExamCyclesRouter } from "./exam-cycles";
import { adminExamDiscoveryRouter } from "./exam-discovery";
import { adminFinalKeyRouter } from "./final-key";
import { adminLatestExamsRouter } from "./latest-exams";
import { adminNormalizationRouter } from "./normalization";
import { adminObjectionsRouter } from "./objections";
import { adminOperationsRouter } from "./operations";
import { adminParserRouter } from "./parser";
import { adminUsersRouter } from "./users";

export const adminRouter = new Hono<{ Variables: AuthVariables }>()
  .route("/exam-cycles", adminExamCyclesRouter)
  .route("/exam-blueprints", adminExamBlueprintsRouter)
  .route("/exam-discovery", adminExamDiscoveryRouter)
  .route("/latest-exams", adminLatestExamsRouter)
  .route("/parser", adminParserRouter)
  .route("/normalization", adminNormalizationRouter)
  .route("/final-key", adminFinalKeyRouter)
  .route("/objections", adminObjectionsRouter)
  .route("/candidates", adminCandidatesRouter)
  .route("/users", adminUsersRouter)
  .route("/", adminOperationsRouter);

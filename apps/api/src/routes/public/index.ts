import { Hono } from "hono";
import { publicCompareRouter } from "./compare";
import { publicExamCyclesRouter } from "./exam-cycles";
import { publicLatestExamsRouter } from "./latest-exams";
import { publicLeaderboardRouter } from "./leaderboard";
import { publicScorecardsRouter } from "./scorecards";

export {
  maskPublicCandidateName,
  maskPublicRollNumber,
} from "../shared/masking";

export const publicRouter = new Hono()
  .route("/", publicExamCyclesRouter)
  .route("/", publicScorecardsRouter)
  .route("/", publicLeaderboardRouter)
  .route("/", publicCompareRouter)
  .route("/", publicLatestExamsRouter);

import { candidatesAdminApi } from "./candidates";
import { examCyclesAdminApi } from "./exam-cycles";
import { latestExamsAdminApi } from "./latest-exams";
import { normalizationAdminApi } from "./normalization";
import { operationsAdminApi } from "./operations";
import { parserAdminApi } from "./parser";
import { usersAdminApi } from "./users";

export * from "./hooks";
export * from "./types";

export const adminApi = {
  ...examCyclesAdminApi,
  ...parserAdminApi,
  ...normalizationAdminApi,
  ...candidatesAdminApi,
  ...usersAdminApi,
  ...operationsAdminApi,
  ...latestExamsAdminApi,
};

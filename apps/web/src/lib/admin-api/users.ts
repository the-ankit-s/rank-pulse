import type {
  AdminUserDetailResponse,
  AdminUsersListResponse,
  AdminUsersQuery,
} from "@repo/shared";
import { apiHttp } from "../http";
import { cleanQueryParams } from "./helpers";

export const usersAdminApi = {
  listAdminUsers: (query: Partial<AdminUsersQuery>) =>
    apiHttp<AdminUsersListResponse>("/api/admin/users", {
      query: cleanQueryParams(query as Record<string, unknown>),
    }),
  getAdminUserDetail: (userId: string) =>
    apiHttp<AdminUserDetailResponse>(
      `/api/admin/users/${encodeURIComponent(userId)}`,
    ),
};

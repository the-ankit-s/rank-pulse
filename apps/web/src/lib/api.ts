import type { AppType } from "@repo/api/app";
import { hc } from "hono/client";
import { env } from "@/env";

export const API_URL = env.NEXT_PUBLIC_API_URL;
export const api = hc<AppType>(API_URL);

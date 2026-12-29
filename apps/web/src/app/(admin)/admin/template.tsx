import type { ReactNode } from "react";
import { PageFade } from "@/components/page-fade";

export default function AdminTemplate({ children }: { children: ReactNode }) {
  return <PageFade>{children}</PageFade>;
}

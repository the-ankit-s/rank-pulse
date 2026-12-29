"use client";

import { AdminPageHeader } from "@/components/admin/admin-page-header";
import {
  RequireAdminSection,
  useAdminContext,
} from "@/components/admin/admin-shell";
import { LatestExamsPanel } from "@/components/admin/latest-exams-panel";
import { isSuperAdmin } from "@/lib/admin-rbac";

function LatestExamsAdminContent() {
  const { user, examCycles } = useAdminContext();
  const canWrite = isSuperAdmin(user.role);

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="Latest Exams & Recruitment Notices"
        description="Self-cleaning feed of active exams. Notices stay live until after the exam ends, refresh automatically when updates drop, and purge expired rows with zero manual DB maintenance."
      />
      <LatestExamsPanel canWrite={canWrite} examCycles={examCycles} />
    </div>
  );
}

export default function AdminLatestExamsPage() {
  return (
    <RequireAdminSection section="latest-exams">
      <LatestExamsAdminContent />
    </RequireAdminSection>
  );
}

"use client";

import { RequireAdminSection } from "@/components/admin/admin-shell";
import { RuntimeSettingsPage } from "@/components/admin/runtime-settings-page";

export default function AdminSettingsPage() {
  return (
    <RequireAdminSection section="settings">
      <RuntimeSettingsPage />
    </RequireAdminSection>
  );
}

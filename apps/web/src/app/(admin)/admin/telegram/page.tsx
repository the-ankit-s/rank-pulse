"use client";

import { AdminPageHeader } from "@/components/admin/admin-page-header";
import {
  RequireAdminSection,
  useAdminContext,
} from "@/components/admin/admin-shell";
import { TelegramSettingsForm } from "@/components/admin/telegram-settings-drawer";
import { UptimeAlertsCard } from "@/components/admin/uptime-alerts-card";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { Badge } from "@/components/ui/badge";
import { isSuperAdmin } from "@/lib/admin-rbac";

function TelegramSettingsPageContent() {
  const { user } = useAdminContext();
  const canEdit = isSuperAdmin(user.role);

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="Telegram & Uptime Alerts"
        description="See live alert health at a glance and edit your encrypted Bot Token, alert switches, quiet hours, and public community link inline."
        badge={
          <ActionTooltip content="Applies globally across all exams and servers.">
            <Badge variant="info" className="cursor-help text-[10px]">
              Global
            </Badge>
          </ActionTooltip>
        }
      />

      <UptimeAlertsCard canTest={canEdit} />

      <TelegramSettingsForm canEdit={canEdit} />
    </div>
  );
}

export default function AdminTelegramPage() {
  return (
    <RequireAdminSection section="broadcasts">
      <TelegramSettingsPageContent />
    </RequireAdminSection>
  );
}

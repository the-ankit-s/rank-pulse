"use client";

import { Bell } from "lucide-react";
import { useState } from "react";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import {
  RequireAdminSection,
  useAdminContext,
} from "@/components/admin/admin-shell";
import { TelegramSettingsDrawer } from "@/components/admin/telegram-settings-drawer";
import { UptimeAlertsCard } from "@/components/admin/uptime-alerts-card";
import { Button } from "@/components/ui/button";
import { isSuperAdmin } from "@/lib/admin-rbac";

function TelegramSettingsPageContent() {
  const { user } = useAdminContext();
  const canEdit = isSuperAdmin(user.role);
  const [drawerOpen, setDrawerOpen] = useState(true);

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="Telegram & Uptime Alerts"
        description="Configure your encrypted Bot Token, Chat ID, per-alert mute switches, warning quiet hours, and public community channel."
        primaryAction={
          <Button
            size="sm"
            tooltip="Open encrypted Telegram settings editor"
            onClick={() => setDrawerOpen(true)}
          >
            <Bell className="h-3.5 w-3.5" />
            Configure Telegram
          </Button>
        }
      />

      <UptimeAlertsCard canTest={canEdit} />

      <TelegramSettingsDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        canEdit={canEdit}
      />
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

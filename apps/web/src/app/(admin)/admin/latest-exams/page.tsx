"use client";

import { Plus, Settings2 } from "lucide-react";
import { useState } from "react";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import {
  RequireAdminSection,
  useAdminContext,
} from "@/components/admin/admin-shell";
import { LatestExamsPanel } from "@/components/admin/latest-exams-panel";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { isSuperAdmin } from "@/lib/admin-rbac";

function LatestExamsAdminContent() {
  const { user, examCycles } = useAdminContext();
  const canWrite = isSuperAdmin(user.role);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="Latest Exams"
        description="Self-cleaning feed of active recruitment notices. Click any KPI card to filter, or open Settings for presets and retention controls."
        badge={
          <ActionTooltip content="Applies globally across all exams — not scoped to the selected exam cycle.">
            <Badge variant="info" className="cursor-help text-[10px]">
              Global
            </Badge>
          </ActionTooltip>
        }
        secondaryAction={
          <Button
            size="sm"
            variant="outline"
            tooltip="Open sync presets, schedule interval, and auto-cleanup controls"
            onClick={() => setSettingsOpen(true)}
          >
            <Settings2 className="h-3.5 w-3.5" />
            Settings
          </Button>
        }
        primaryAction={
          canWrite ? (
            <Button
              size="sm"
              tooltip="Paste any recruitment detail URL to import or refresh it immediately"
              onClick={() => setImportOpen(true)}
            >
              <Plus className="h-3.5 w-3.5" />
              Import URL
            </Button>
          ) : undefined
        }
      />
      <LatestExamsPanel
        canWrite={canWrite}
        examCycles={examCycles}
        settingsOpen={settingsOpen}
        onSettingsOpenChange={setSettingsOpen}
        importOpen={importOpen}
        onImportOpenChange={setImportOpen}
      />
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

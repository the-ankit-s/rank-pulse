"use client";

import {
  HORIZONTAL_CATEGORIES,
  PAPER_LANGUAGES,
  VERTICAL_CATEGORIES,
} from "@repo/shared";
import { useMutation } from "@tanstack/react-query";
import { format } from "date-fns";
import { Eye, Search, Tag, Trash2 } from "lucide-react";
import { useQueryState } from "nuqs";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import {
  RequireAdminSection,
  useAdminContext,
} from "@/components/admin/admin-shell";
import { DetailDrawer } from "@/components/admin/detail-drawer";
import { VirtualTable } from "@/components/admin/virtual-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { adminApi, type CandidateLookupRow } from "@/lib/admin-api";
import { canManageCandidates } from "@/lib/admin-rbac";
import { extractApiError } from "@/lib/http";

function CandidatesContent() {
  const { user, selectedCycleId } = useAdminContext();
  const canEdit = canManageCandidates(user.role);

  const [rollParam, setRollParam] = useQueryState("roll", { defaultValue: "" });
  const [rollQuery, setRollQuery] = useState(rollParam);
  const [results, setResults] = useState<CandidateLookupRow[]>([]);
  const [inspectRow, setInspectRow] = useState<CandidateLookupRow | null>(null);
  const [tagTarget, setTagTarget] = useState<CandidateLookupRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CandidateLookupRow | null>(
    null,
  );
  const [deleteConfirmText, setDeleteConfirmText] = useState("");

  const [verticalCategory, setVerticalCategory] = useState("UR");
  const [horizontalCategory, setHorizontalCategory] = useState("NONE");
  const [regionCode, setRegionCode] = useState("");
  const [paperLanguage, setPaperLanguage] = useState("EN");
  const [reason, setReason] = useState("");

  const lookupMutation = useMutation({
    mutationFn: (q: string) =>
      adminApi.lookupCandidates(q.trim(), selectedCycleId || undefined),
    onSuccess: (res) => {
      setResults(res.candidates);
      toast.success(`Found ${res.candidates.length} candidate record(s)`);
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const { mutate: runLookup } = lookupMutation;

  useEffect(() => {
    if (rollParam.trim()) {
      setRollQuery(rollParam);
      runLookup(rollParam);
    }
  }, [rollParam, runLookup]);

  const tagMutation = useMutation({
    mutationFn: () => {
      if (!tagTarget) throw new Error("No candidate selected");
      return adminApi.updateCandidateTags(tagTarget.id, {
        verticalCategory:
          verticalCategory as (typeof VERTICAL_CATEGORIES)[number],
        horizontalCategory:
          horizontalCategory as (typeof HORIZONTAL_CATEGORIES)[number],
        regionCode: regionCode.trim() || null,
        paperLanguage:
          paperLanguage as (typeof PAPER_LANGUAGES)[number]["code"],
        reason: reason.trim(),
      });
    },
    onSuccess: () => {
      toast.success("Candidate tags updated & audited");
      setTagTarget(null);
      setReason("");
      if (rollQuery.trim()) lookupMutation.mutate(rollQuery);
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminApi.deleteCandidate(id),
    onSuccess: () => {
      toast.success("Candidate record deleted & audited");
      setDeleteTarget(null);
      setInspectRow(null);
      setDeleteConfirmText("");
      if (rollQuery.trim()) lookupMutation.mutate(rollQuery);
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const openTagModal = (row: CandidateLookupRow) => {
    setTagTarget(row);
    setVerticalCategory(row.verticalCategory);
    setHorizontalCategory(row.horizontalCategory);
    setRegionCode(row.regionCode ?? "");
    setPaperLanguage(row.paperLanguage);
    setReason("");
  };

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="Candidate Support & Tag Fixes"
        description="Lookup full unstripped student records by roll number (password hashes never exposed). Every edit or deletion is audited."
        badge={<Badge variant="neutral">{results.length} Result(s)</Badge>}
      />

      <Card className="sticky top-[7.75rem] z-10 p-3">
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = rollQuery.trim();
            if (!trimmed) return;
            void setRollParam(trimmed);
            lookupMutation.mutate(trimmed);
          }}
        >
          <div className="min-w-60 flex-1 space-y-1">
            <Label htmlFor="cand-roll" className="text-[11px]">
              Roll Number
            </Label>
            <Input
              id="cand-roll"
              className="h-8 font-mono text-xs"
              placeholder="e.g., 2201099887"
              value={rollQuery}
              onChange={(e) => setRollQuery(e.target.value)}
            />
          </div>
          <Button
            type="submit"
            size="sm"
            disabled={!rollQuery.trim() || lookupMutation.isPending}
          >
            <Search className="h-3.5 w-3.5" />
            Lookup
          </Button>
        </form>
      </Card>

      <VirtualTable
        rows={results}
        getRowKey={(r) => r.id}
        ariaLabel="Candidate lookup results"
        heightClassName="h-[calc(100vh-19rem)] min-h-[22rem]"
        emptyMessage="Search by roll number (or press Ctrl+K anywhere) to inspect candidate records."
        onRowClick={(r) => setInspectRow(r)}
        columns={[
          {
            key: "roll",
            header: "Roll No.",
            width: "130px",
            render: (r) => (
              <span className="font-mono font-medium">{r.rollNumber}</span>
            ),
          },
          {
            key: "name",
            header: "Name",
            width: "1fr",
            render: (r) => r.candidateName,
          },
          {
            key: "shift",
            header: "Shift",
            width: "135px",
            render: (r) => (
              <span className="font-mono text-[11px]">{r.shiftKey}</span>
            ),
          },
          {
            key: "cat",
            header: "Tags",
            width: "160px",
            render: (r) =>
              `${r.verticalCategory} / ${r.horizontalCategory} / ${r.regionCode ?? "—"}`,
          },
          {
            key: "q",
            header: "State",
            width: "105px",
            render: (r) => (
              <Badge variant={r.isQuarantined ? "warning" : "safe"}>
                {r.isQuarantined ? "Quarantined" : "Active"}
              </Badge>
            ),
          },
          {
            key: "actions",
            header: "",
            width: "165px",
            align: "right",
            render: (r) => (
              <div className="flex justify-end gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  title="Inspect unstripped metadata"
                  onClick={() => setInspectRow(r)}
                >
                  <Eye className="h-3.5 w-3.5" />
                </Button>
                {canEdit && (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openTagModal(r)}
                    >
                      <Tag className="h-3 w-3" /> Tags
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setDeleteTarget(r);
                        setDeleteConfirmText("");
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                    </Button>
                  </>
                )}
              </div>
            ),
          },
        ]}
      />

      <DetailDrawer
        open={Boolean(inspectRow)}
        onOpenChange={(open) => !open && setInspectRow(null)}
        title={inspectRow?.candidateName ?? "Candidate"}
        description={
          inspectRow
            ? `Roll ${inspectRow.rollNumber} · Shift ${inspectRow.shiftKey}`
            : undefined
        }
        badge={
          inspectRow ? (
            <Badge variant={inspectRow.isQuarantined ? "warning" : "safe"}>
              {inspectRow.isQuarantined ? "Quarantined" : "Active"}
            </Badge>
          ) : undefined
        }
        footer={
          inspectRow && canEdit ? (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setDeleteTarget(inspectRow);
                  setDeleteConfirmText("");
                }}
              >
                <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                Delete Record
              </Button>
              <Button size="sm" onClick={() => openTagModal(inspectRow)}>
                <Tag className="h-3.5 w-3.5" />
                Edit Tags
              </Button>
            </>
          ) : undefined
        }
      >
        {inspectRow && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-surface-muted/40 p-3">
              <div>
                <p className="text-[10px] text-muted-foreground uppercase">
                  Roll Number
                </p>
                <p className="mt-0.5 font-mono font-medium">
                  {inspectRow.rollNumber}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground uppercase">
                  Date of Birth
                </p>
                <p className="mt-0.5">{inspectRow.dob ?? "—"}</p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground uppercase">
                  Exam Date / Time
                </p>
                <p className="mt-0.5">
                  {inspectRow.examDate ?? "—"} {inspectRow.examTime ?? ""}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground uppercase">
                  Gender / Language
                </p>
                <p className="mt-0.5">
                  {inspectRow.gender} · {inspectRow.paperLanguage}
                </p>
              </div>
              <div className="col-span-2">
                <p className="text-[10px] text-muted-foreground uppercase">
                  Venue
                </p>
                <p className="mt-0.5">{inspectRow.venue ?? "—"}</p>
              </div>
              <div className="col-span-2">
                <p className="text-[10px] text-muted-foreground uppercase">
                  Exam / Subject
                </p>
                <p className="mt-0.5">{inspectRow.examSubject ?? "—"}</p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground uppercase">
                  Categories / Region
                </p>
                <p className="mt-0.5">
                  {inspectRow.verticalCategory} /{" "}
                  {inspectRow.horizontalCategory} /{" "}
                  {inspectRow.regionCode ?? "—"}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground uppercase">
                  Source / Created
                </p>
                <p className="mt-0.5">
                  {inspectRow.sourceType} ·{" "}
                  {format(new Date(inspectRow.createdAt), "dd MMM yyyy")}
                </p>
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-[11px] font-semibold text-muted-foreground uppercase">
                Extra Fields (Unstripped)
              </p>
              <pre className="max-h-56 overflow-auto rounded-lg border border-border bg-background p-3 font-mono text-[11px]">
                {JSON.stringify(inspectRow.extraFields ?? {}, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </DetailDrawer>

      <Dialog
        open={Boolean(tagTarget)}
        onOpenChange={(open) => !open && setTagTarget(null)}
      >
        <DialogContent>
          <DialogTitle>Update Candidate Tags</DialogTitle>
          <DialogDescription>
            {tagTarget?.candidateName} ({tagTarget?.rollNumber})
          </DialogDescription>
          <div className="mt-4 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Vertical Category</Label>
                <Select
                  value={verticalCategory}
                  onValueChange={setVerticalCategory}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {VERTICAL_CATEGORIES.map((v) => (
                      <SelectItem key={v} value={v}>
                        {v}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Horizontal Tag</Label>
                <Select
                  value={horizontalCategory}
                  onValueChange={setHorizontalCategory}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {HORIZONTAL_CATEGORIES.map((h) => (
                      <SelectItem key={h} value={h}>
                        {h}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="tag-region">Region Code</Label>
                <Input
                  id="tag-region"
                  value={regionCode}
                  onChange={(e) => setRegionCode(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>Paper Language</Label>
                <Select value={paperLanguage} onValueChange={setPaperLanguage}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PAPER_LANGUAGES.map((l) => (
                      <SelectItem key={l.code} value={l.code}>
                        {l.code} · {l.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="tag-reason">Audit Reason (required)</Label>
              <Input
                id="tag-reason"
                placeholder="Candidate requested category fix"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setTagTarget(null)}>
              Cancel
            </Button>
            <Button
              disabled={!reason.trim() || tagMutation.isPending}
              onClick={() => tagMutation.mutate()}
            >
              Save Tags
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <DialogContent>
          <DialogTitle>Delete Candidate Record</DialogTitle>
          <DialogDescription>
            Type{" "}
            <span className="font-mono font-semibold">
              {deleteTarget?.rollNumber}
            </span>{" "}
            to permanently delete this submission and its snapshots/diffs. An
            immutable audit log entry will be preserved.
          </DialogDescription>
          <Input
            className="mt-4 font-mono"
            placeholder="Confirm roll number"
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
          />
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              disabled={
                deleteConfirmText !== deleteTarget?.rollNumber ||
                deleteMutation.isPending
              }
              onClick={() =>
                deleteTarget && deleteMutation.mutate(deleteTarget.id)
              }
            >
              Delete Permanently
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function AdminCandidatesPage() {
  return (
    <RequireAdminSection section="candidates">
      <CandidatesContent />
    </RequireAdminSection>
  );
}

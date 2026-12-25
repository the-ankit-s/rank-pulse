"use client";

import {
  HORIZONTAL_CATEGORIES,
  PAPER_LANGUAGES,
  VERTICAL_CATEGORIES,
} from "@repo/shared";
import { useMutation } from "@tanstack/react-query";
import { Search, Tag, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  RequireAdminSection,
  useAdminContext,
} from "@/components/admin/admin-shell";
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

  const [rollQuery, setRollQuery] = useState("");
  const [results, setResults] = useState<CandidateLookupRow[]>([]);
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
    mutationFn: () =>
      adminApi.lookupCandidates(rollQuery.trim(), selectedCycleId || undefined),
    onSuccess: (res) => {
      setResults(res.candidates);
      toast.success(`Found ${res.candidates.length} candidate record(s)`);
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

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
      if (rollQuery.trim()) lookupMutation.mutate();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminApi.deleteCandidate(id),
    onSuccess: () => {
      toast.success("Candidate record deleted & audited");
      setDeleteTarget(null);
      setDeleteConfirmText("");
      if (rollQuery.trim()) lookupMutation.mutate();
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
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">
          Candidate Support & Tag Fixes
        </h1>
        <p className="text-xs text-muted-foreground">
          Lookup full unstripped student records by roll number (password hashes
          never exposed). Only explicit audited Support/Super Admin actions may
          modify or delete records.
        </p>
      </div>

      <Card className="p-4">
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (rollQuery.trim()) lookupMutation.mutate();
          }}
        >
          <div className="min-w-60 flex-1 space-y-1">
            <Label htmlFor="cand-roll">Roll Number</Label>
            <Input
              id="cand-roll"
              placeholder="e.g., 2201099887"
              value={rollQuery}
              onChange={(e) => setRollQuery(e.target.value)}
            />
          </div>
          <Button
            type="submit"
            disabled={!rollQuery.trim() || lookupMutation.isPending}
          >
            <Search className="h-4 w-4" />
            Lookup
          </Button>
        </form>
      </Card>

      <VirtualTable
        rows={results}
        getRowKey={(r) => r.id}
        ariaLabel="Candidate lookup results"
        heightClassName="h-80"
        emptyMessage="Search by roll number to inspect candidate records."
        columns={[
          {
            key: "roll",
            header: "Roll No.",
            width: "120px",
            render: (r) => <span className="font-mono">{r.rollNumber}</span>,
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
            width: "120px",
            render: (r) => r.shiftKey,
          },
          {
            key: "cat",
            header: "Tags",
            width: "140px",
            render: (r) =>
              `${r.verticalCategory} / ${r.horizontalCategory} / ${r.regionCode ?? "—"}`,
          },
          {
            key: "q",
            header: "State",
            width: "100px",
            render: (r) => (
              <Badge variant={r.isQuarantined ? "warning" : "safe"}>
                {r.isQuarantined ? "Quarantined" : "Active"}
              </Badge>
            ),
          },
          {
            key: "actions",
            header: "",
            width: "140px",
            align: "right",
            render: (r) =>
              canEdit ? (
                <div className="flex justify-end gap-1">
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
                </div>
              ) : null,
          },
        ]}
      />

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

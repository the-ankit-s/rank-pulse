"use client";

import {
  type ExtraFieldDef,
  GENDERS,
  HORIZONTAL_CATEGORIES,
  INDIAN_STATES_UTS,
  PAPER_LANGUAGES,
  type RegionType,
  RRB_ZONES,
  VERTICAL_CATEGORIES,
} from "@repo/shared";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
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
import { Textarea } from "@/components/ui/textarea";

export interface EditableCandidateTarget {
  id: string;
  candidateName: string;
  rollNumber: string;
  verticalCategory: string;
  horizontalCategory: string;
  gender: string;
  regionCode: string | null;
  paperLanguage: string;
  extraFields: Record<string, unknown>;
}

export function EditProfileDialog({
  target,
  onClose,
  regionType,
  extraFieldsSchema,
  pending,
  onSave,
}: {
  target: EditableCandidateTarget | null;
  onClose: () => void;
  regionType: RegionType;
  extraFieldsSchema: ExtraFieldDef[];
  pending: boolean;
  onSave: (payload: {
    id: string;
    verticalCategory: (typeof VERTICAL_CATEGORIES)[number];
    horizontalCategory: (typeof HORIZONTAL_CATEGORIES)[number];
    gender: (typeof GENDERS)[number];
    regionCode: string | null;
    paperLanguage: (typeof PAPER_LANGUAGES)[number]["code"];
    extraFields: Record<string, unknown>;
    reason: string;
  }) => void;
}) {
  const [verticalCategory, setVerticalCategory] = useState("UR");
  const [horizontalCategory, setHorizontalCategory] = useState("NONE");
  const [gender, setGender] = useState("NONE");
  const [regionCode, setRegionCode] = useState("");
  const [paperLanguage, setPaperLanguage] = useState("EN");
  const [extraDraft, setExtraDraft] = useState<Record<string, unknown>>({});
  const [reason, setReason] = useState("");

  useEffect(() => {
    if (!target) return;
    setVerticalCategory(target.verticalCategory);
    setHorizontalCategory(target.horizontalCategory);
    setGender(target.gender);
    setRegionCode(target.regionCode ?? "");
    setPaperLanguage(target.paperLanguage);
    setExtraDraft({ ...(target.extraFields ?? {}) });
    setReason("");
  }, [target]);

  const regionOptions =
    regionType === "RRB_ZONES_21"
      ? RRB_ZONES.map((z) => ({ code: z.code, label: `RRB ${z.label}` }))
      : INDIAN_STATES_UTS.map((s) => ({ code: s.code, label: s.label }));

  return (
    <Dialog open={Boolean(target)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogTitle>Edit Candidate Profile & Tags</DialogTitle>
        <DialogDescription>
          {target?.candidateName} · Roll {target?.rollNumber}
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
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1">
              <Label>Gender</Label>
              <Select value={gender} onValueChange={setGender}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {GENDERS.map((g) => (
                    <SelectItem key={g} value={g}>
                      {g}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>
                {regionType === "RRB_ZONES_21" ? "RRB Zone" : "State / UT"}
              </Label>
              <Select
                value={regionCode || "__NONE__"}
                onValueChange={(v) => setRegionCode(v === "__NONE__" ? "" : v)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__NONE__">Unset</SelectItem>
                  {regionOptions.map((r) => (
                    <SelectItem key={r.code} value={r.code}>
                      {r.code} · {r.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Language</Label>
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

          {extraFieldsSchema.length > 0 && (
            <div className="space-y-2 rounded-lg border border-border bg-surface-muted/40 p-3">
              <p className="text-[11px] font-semibold text-muted-foreground uppercase">
                Exam Extra Fields
              </p>
              <div className="grid grid-cols-2 gap-3">
                {extraFieldsSchema.map((field) => {
                  const val = extraDraft[field.key];
                  if (field.type === "boolean") {
                    return (
                      <label
                        key={field.key}
                        className="flex cursor-pointer items-center gap-2 text-xs"
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(val)}
                          onChange={(e) =>
                            setExtraDraft((prev) => ({
                              ...prev,
                              [field.key]: e.target.checked,
                            }))
                          }
                          className="h-3.5 w-3.5 rounded border-border accent-primary"
                        />
                        <span>{field.label}</span>
                      </label>
                    );
                  }
                  return (
                    <div key={field.key} className="space-y-1">
                      <Label className="text-[11px]">{field.label}</Label>
                      <Input
                        className="h-8 text-xs"
                        value={
                          val !== undefined && val !== null ? String(val) : ""
                        }
                        onChange={(e) =>
                          setExtraDraft((prev) => ({
                            ...prev,
                            [field.key]: e.target.value,
                          }))
                        }
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-1">
            <Label htmlFor="cand-profile-reason">Audit Reason (required)</Label>
            <Input
              id="cand-profile-reason"
              placeholder="Candidate submitted category correction request"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!reason.trim() || pending || !target}
            onClick={() =>
              target &&
              onSave({
                id: target.id,
                verticalCategory:
                  verticalCategory as (typeof VERTICAL_CATEGORIES)[number],
                horizontalCategory:
                  horizontalCategory as (typeof HORIZONTAL_CATEGORIES)[number],
                gender: gender as (typeof GENDERS)[number],
                regionCode: regionCode || null,
                paperLanguage:
                  paperLanguage as (typeof PAPER_LANGUAGES)[number]["code"],
                extraFields: extraDraft,
                reason: reason.trim(),
              })
            }
          >
            Save Profile
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function ReasonActionDialog({
  open,
  title,
  description,
  confirmLabel,
  placeholder,
  pending,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  placeholder: string;
  pending: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  useEffect(() => {
    if (open) setReason("");
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
        <div className="mt-4 space-y-1.5">
          <Label>Audit Reason (required)</Label>
          <Textarea
            placeholder={placeholder}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!reason.trim() || pending}
            onClick={() => onConfirm(reason.trim())}
          >
            {confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteCandidateDialog({
  target,
  pending,
  onClose,
  onConfirm,
}: {
  target: { id: string; rollNumber: string; candidateName: string } | null;
  pending: boolean;
  onClose: () => void;
  onConfirm: (id: string) => void;
}) {
  const [confirmText, setConfirmText] = useState("");
  useEffect(() => {
    if (target) setConfirmText("");
  }, [target]);

  return (
    <Dialog open={Boolean(target)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogTitle>Delete Candidate Record</DialogTitle>
        <DialogDescription>
          Type{" "}
          <span className="font-mono font-semibold">{target?.rollNumber}</span>{" "}
          to permanently delete {target?.candidateName}&apos;s submission and
          score snapshots. An immutable audit log entry will remain.
        </DialogDescription>
        <Input
          className="mt-4 font-mono"
          placeholder="Confirm roll number"
          value={confirmText}
          onChange={(e) => setConfirmText(e.target.value)}
        />
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={confirmText !== target?.rollNumber || pending || !target}
            onClick={() => target && onConfirm(target.id)}
          >
            Delete Permanently
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

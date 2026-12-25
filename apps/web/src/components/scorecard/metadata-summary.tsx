"use client";

import type { ParsedStudentMetadata } from "@repo/shared";
import { format, isValid, parseISO } from "date-fns";
import { Calendar, Clock, Hash, MapPin, User } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

function formatDateSafe(raw: string): string {
  const parsed = parseISO(raw);
  if (isValid(parsed)) {
    return format(parsed, "dd MMM yyyy");
  }
  return raw;
}

export function MetadataSummary({
  metadata,
  isPreview,
  isQuarantined,
  parserProfileVersion,
}: {
  metadata: ParsedStudentMetadata;
  isPreview: boolean;
  isQuarantined: boolean;
  parserProfileVersion: number;
}) {
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">
              {metadata.candidateName}
            </h1>
            {isPreview && <Badge variant="info">Interactive Preview</Badge>}
            {isQuarantined && (
              <Badge variant="reach">Quarantined (excluded from ranks)</Badge>
            )}
            <Badge variant="neutral">Parser v{parserProfileVersion}</Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {metadata.examSubject}
          </p>
        </div>
      </div>

      <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
        <div className="flex items-start gap-2">
          <Hash className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <div>
            <dt className="text-muted-foreground">Roll Number</dt>
            <dd className="font-mono font-medium text-foreground">
              {metadata.rollNumber}
            </dd>
          </div>
        </div>
        <div className="flex items-start gap-2">
          <User className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <div>
            <dt className="text-muted-foreground">Date of Birth</dt>
            <dd className="font-medium text-foreground">
              {formatDateSafe(metadata.dob)}
            </dd>
          </div>
        </div>
        <div className="flex items-start gap-2">
          <Calendar className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <div>
            <dt className="text-muted-foreground">Exam Date</dt>
            <dd className="font-medium text-foreground">
              {formatDateSafe(metadata.examDate)}
            </dd>
          </div>
        </div>
        <div className="flex items-start gap-2">
          <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <div>
            <dt className="text-muted-foreground">Shift / Exam Time</dt>
            <dd className="font-medium text-foreground">{metadata.examTime}</dd>
          </div>
        </div>
        <div className="flex items-start gap-2 sm:col-span-2">
          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <div>
            <dt className="text-muted-foreground">Exam Venue</dt>
            <dd className="font-medium text-foreground">{metadata.venue}</dd>
          </div>
        </div>
      </dl>
    </Card>
  );
}

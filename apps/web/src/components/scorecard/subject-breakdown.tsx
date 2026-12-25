"use client";

import type { SubjectScore } from "@repo/shared";
import { Card } from "@/components/ui/card";

export function SubjectBreakdown({ subjects }: { subjects: SubjectScore[] }) {
  return (
    <Card>
      <h2 className="text-sm font-semibold">Subject-1..4 Breakdown</h2>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[560px] text-left text-xs">
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <th className="py-2 pr-3 font-medium">Subject</th>
              <th className="px-3 py-2 font-medium">Attempted</th>
              <th className="px-3 py-2 font-medium">Unattempted</th>
              <th className="px-3 py-2 font-medium">Right</th>
              <th className="px-3 py-2 font-medium">Wrong</th>
              <th className="px-3 py-2 font-medium">Bonus</th>
              <th className="px-3 py-2 font-medium">Marks</th>
              <th className="py-2 pl-3 text-right font-medium">Sub. Rank</th>
            </tr>
          </thead>
          <tbody>
            {subjects.map((sub) => (
              <tr
                key={sub.subject}
                className="border-b border-border/60 last:border-0"
              >
                <td className="py-2.5 pr-3 font-medium">{sub.subject}</td>
                <td className="px-3 py-2.5 font-mono">{sub.attempted}</td>
                <td className="px-3 py-2.5 font-mono">{sub.unattempted}</td>
                <td className="px-3 py-2.5 font-mono text-emerald-700 dark:text-emerald-300">
                  {sub.right}
                </td>
                <td className="px-3 py-2.5 font-mono text-rose-700 dark:text-rose-300">
                  {sub.wrong}
                </td>
                <td className="px-3 py-2.5 font-mono">{sub.bonus}</td>
                <td className="px-3 py-2.5 font-mono font-semibold">
                  {sub.marks}
                </td>
                <td className="py-2.5 pl-3 text-right font-mono">
                  {sub.subjectRank ?? "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

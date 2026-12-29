"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PrintNoticeButton() {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="h-8 gap-1.5 text-xs print:hidden"
      onClick={() => window.print()}
    >
      <Printer className="h-3.5 w-3.5" />
      Print / PDF
    </Button>
  );
}

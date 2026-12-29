"use client";

import { useVirtualizer } from "@tanstack/react-virtual";
import { type ReactNode, useRef } from "react";
import { cn } from "@/lib/utils";

export interface VirtualColumn<T> {
  key: string;
  header: string;
  width?: string;
  align?: "left" | "right";
  render: (row: T, index: number) => ReactNode;
}

export interface VirtualTableProps<T> {
  rows: T[];
  columns: VirtualColumn<T>[];
  getRowKey: (row: T, index: number) => string;
  ariaLabel: string;
  estimateSize?: number;
  heightClassName?: string;
  emptyMessage?: string;
  minWidthClassName?: string;
  rowClassName?: (row: T, index: number) => string | undefined;
  onRowClick?: (row: T, index: number) => void;
}

export function VirtualTable<T>({
  rows,
  columns,
  getRowKey,
  ariaLabel,
  estimateSize = 44,
  heightClassName = "h-80",
  emptyMessage = "No records found.",
  minWidthClassName = "min-w-[640px]",
  rowClassName,
  onRowClick,
}: VirtualTableProps<T>) {
  const parentRef = useRef<HTMLDivElement>(null);

  const gridTemplateColumns = columns
    .map((col) => col.width ?? "minmax(0, 1fr)")
    .join(" ");

  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => estimateSize,
    overscan: 8,
  });

  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-surface">
      <div className={minWidthClassName}>
        <div
          style={{ gridTemplateColumns }}
          className="grid items-center gap-2 overflow-y-hidden border-b border-border bg-surface-muted/50 px-3 py-2 text-xs font-medium text-muted-foreground [scrollbar-gutter:stable]"
        >
          {columns.map((col) => (
            <span
              key={col.key}
              className={cn(col.align === "right" && "text-right")}
            >
              {col.header}
            </span>
          ))}
        </div>

        {rows.length === 0 ? (
          <div className="flex h-28 items-center justify-center px-4 text-xs text-muted-foreground">
            {emptyMessage}
          </div>
        ) : (
          <section
            ref={parentRef}
            className={cn(
              "overflow-y-auto [scrollbar-gutter:stable]",
              heightClassName,
            )}
            aria-label={ariaLabel}
          >
            <div
              style={{
                height: `${rowVirtualizer.getTotalSize()}px`,
                position: "relative",
                width: "100%",
              }}
            >
              {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                const row = rows[virtualRow.index];
                if (row === undefined) return null;
                const rowStyle = {
                  position: "absolute" as const,
                  top: 0,
                  left: 0,
                  width: "100%",
                  height: `${virtualRow.size}px`,
                  transform: `translateY(${virtualRow.start}px)`,
                  gridTemplateColumns,
                };
                const cells = columns.map((col) => (
                  <div
                    key={col.key}
                    className={cn(
                      "min-w-0 truncate",
                      col.align === "right" && "text-right",
                    )}
                  >
                    {col.render(row, virtualRow.index)}
                  </div>
                ));

                if (onRowClick) {
                  return (
                    // biome-ignore lint/a11y/useSemanticElements: virtualized CSS grid row contains interactive cell controls
                    <div
                      key={getRowKey(row, virtualRow.index)}
                      style={rowStyle}
                      role="row"
                      tabIndex={0}
                      className={cn(
                        "grid cursor-pointer items-center gap-2 border-b border-border/60 px-3 text-xs transition-colors hover:bg-surface-muted/60",
                        rowClassName?.(row, virtualRow.index),
                      )}
                      onClick={(e) => {
                        const target = e.target as HTMLElement;
                        if (
                          target.closest(
                            "button, a, input, select, textarea, [role='menuitem']",
                          )
                        ) {
                          return;
                        }
                        onRowClick(row, virtualRow.index);
                      }}
                      onKeyDown={(e) => {
                        const target = e.target as HTMLElement;
                        if (
                          target.closest(
                            "button, a, input, select, textarea, [role='menuitem']",
                          )
                        ) {
                          return;
                        }
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onRowClick(row, virtualRow.index);
                        }
                      }}
                    >
                      {cells}
                    </div>
                  );
                }

                return (
                  <div
                    key={getRowKey(row, virtualRow.index)}
                    style={rowStyle}
                    className={cn(
                      "grid items-center gap-2 border-b border-border/60 px-3 text-xs",
                      rowClassName?.(row, virtualRow.index),
                    )}
                  >
                    {cells}
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

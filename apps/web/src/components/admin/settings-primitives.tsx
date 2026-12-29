"use client";

import {
  AlertTriangle,
  ChevronDown,
  Minus,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { type ReactNode, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { HelpTooltip } from "@/components/ui/help-tooltip";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn, interactivePressClass } from "@/lib/utils";

export function SettingsSection({
  title,
  description,
  icon,
  badge,
  collapsible = false,
  defaultOpen = true,
  children,
  className,
}: {
  title: string;
  description?: string;
  icon?: ReactNode;
  badge?: ReactNode;
  collapsible?: boolean;
  defaultOpen?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const prefersReducedMotion = useReducedMotion();

  return (
    <section
      className={cn(
        "rounded-2xl border border-border bg-surface p-4 shadow-2xs",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {collapsible ? (
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
              className="group flex w-full items-center justify-between gap-2 text-left"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {icon && (
                    <span className="text-accent-text shrink-0">{icon}</span>
                  )}
                  <h3 className="text-xs font-bold text-foreground">{title}</h3>
                  {badge}
                </div>
                {description && (
                  <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                    {description}
                  </p>
                )}
              </div>
              <ChevronDown
                className={cn(
                  "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:text-foreground",
                  open && "rotate-180",
                )}
              />
            </button>
          ) : (
            <div>
              <div className="flex flex-wrap items-center gap-2">
                {icon && (
                  <span className="text-accent-text shrink-0">{icon}</span>
                )}
                <h3 className="text-xs font-bold text-foreground">{title}</h3>
                {badge}
              </div>
              {description && (
                <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                  {description}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      <AnimatePresence initial={false}>
        {(!collapsible || open) && (
          <motion.div
            initial={
              collapsible && !prefersReducedMotion
                ? { opacity: 0, height: 0 }
                : false
            }
            animate={{ opacity: 1, height: "auto" }}
            exit={
              collapsible && !prefersReducedMotion
                ? { opacity: 0, height: 0 }
                : undefined
            }
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="mt-3.5 space-y-3">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

export function SettingsToggleRow({
  id,
  label,
  description,
  help,
  badge,
  checked,
  disabled,
  dirty = false,
  dangerWhenOn = false,
  compact = false,
  onChange,
}: {
  id: string;
  label: string;
  description?: string;
  help?: string;
  badge?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  dirty?: boolean;
  dangerWhenOn?: boolean;
  compact?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 rounded-xl border transition-colors",
        compact ? "px-3 py-2.5" : "p-3.5",
        dirty
          ? "border-warning-border bg-warning-soft/35"
          : "border-border/80 bg-background/60 hover:border-border",
      )}
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <Label
            htmlFor={id}
            className="cursor-pointer text-xs font-semibold text-foreground"
          >
            {label}
          </Label>
          {help && <HelpTooltip content={help} />}
          {badge}
          {dirty && (
            <Badge variant="warning" className="px-1.5 py-0 text-[9.5px]">
              Modified
            </Badge>
          )}
        </div>
        {description && (
          <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
            {description}
          </p>
        )}
      </div>

      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50",
          checked
            ? dangerWhenOn
              ? "border-danger-border bg-danger"
              : "border-accent bg-accent"
            : "border-border bg-surface-muted",
          interactivePressClass,
        )}
      >
        <span
          className={cn(
            "pointer-events-none inline-block h-4 w-4 rounded-full bg-on-solid shadow-xs transition-transform duration-150",
            checked ? "translate-x-6" : "translate-x-1",
          )}
        />
      </button>
    </div>
  );
}

export function SettingsNumberField({
  id,
  label,
  hint,
  liveHint,
  help,
  unit,
  value,
  min,
  max,
  step = 1,
  dirty = false,
  disabled = false,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  liveHint?: string;
  help?: string;
  unit?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  dirty?: boolean;
  disabled?: boolean;
  onChange: (next: number) => void;
}) {
  const safeVal = Number.isFinite(value) ? value : min;
  const clamp = (n: number) => Math.max(min, Math.min(max, n));

  return (
    <div
      className={cn(
        "rounded-xl border p-3.5 transition-colors",
        dirty
          ? "border-warning-border bg-warning-soft/35"
          : "border-border/80 bg-background/60 hover:border-border",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Label htmlFor={id} className="text-xs font-semibold text-foreground">
            {label}
          </Label>
          {help && <HelpTooltip content={help} />}
        </div>
        {dirty && (
          <Badge variant="warning" className="px-1.5 py-0 text-[9.5px]">
            Modified
          </Badge>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <div className="inline-flex items-center rounded-lg border border-border bg-surface shadow-2xs">
          <button
            type="button"
            aria-label={`Decrease ${label}`}
            disabled={disabled || safeVal <= min}
            onClick={() => onChange(clamp(safeVal - step))}
            className="flex h-8 w-7 items-center justify-center rounded-l-lg text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground disabled:opacity-40"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <Input
            id={id}
            type="number"
            min={min}
            max={max}
            step={step}
            disabled={disabled}
            value={safeVal}
            onChange={(e) => {
              const parsed = Number(e.target.value);
              if (!Number.isNaN(parsed)) onChange(parsed);
            }}
            className="h-8 w-20 rounded-none border-x border-y-0 bg-transparent px-2 text-center font-mono text-xs font-semibold tabular-nums shadow-none focus-visible:ring-0"
          />
          <button
            type="button"
            aria-label={`Increase ${label}`}
            disabled={disabled || safeVal >= max}
            onClick={() => onChange(clamp(safeVal + step))}
            className="flex h-8 w-7 items-center justify-center rounded-r-lg text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        {unit && (
          <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[10.5px] font-semibold text-foreground/80">
            {unit}
          </span>
        )}
        <span className="ml-auto text-[10.5px] text-muted-foreground tabular-nums">
          {min}–{max}
        </span>
      </div>

      {liveHint && (
        <p className="mt-1.5 text-[11px] font-medium text-accent-text">
          {liveHint}
        </p>
      )}
      {hint && (
        <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}

export interface PresetItem<K extends string = string> {
  key: K;
  label: string;
  description: string;
}

export function SettingsPresetBar<K extends string>({
  presets,
  activeKey,
  disabled = false,
  onSelect,
}: {
  presets: readonly PresetItem<K>[];
  activeKey: K | "CUSTOM";
  disabled?: boolean;
  onSelect: (key: K) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-muted-foreground uppercase">
          <Sparkles className="h-3.5 w-3.5 text-accent-text" />
          Quick Presets
        </p>
        {activeKey === "CUSTOM" && (
          <Badge variant="info" className="text-[10px]">
            Custom Configuration
          </Badge>
        )}
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        {presets.map((preset) => {
          const isActive = activeKey === preset.key;
          return (
            <button
              key={preset.key}
              type="button"
              disabled={disabled}
              aria-pressed={isActive}
              onClick={() => onSelect(preset.key)}
              className={cn(
                "group rounded-xl border p-3 text-left transition-all duration-150 disabled:cursor-not-allowed disabled:opacity-50",
                interactivePressClass,
                isActive
                  ? "border-accent bg-accent-soft/65 shadow-2xs ring-1 ring-accent-border"
                  : "border-border bg-background/60 hover:border-accent-border hover:bg-surface-muted/40",
              )}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span
                  className={cn(
                    "text-xs font-bold",
                    isActive ? "text-accent-text" : "text-foreground",
                  )}
                >
                  {preset.label}
                </span>
                {isActive && (
                  <span className="h-2 w-2 shrink-0 rounded-full bg-accent" />
                )}
              </div>
              <p className="mt-1 text-[10.5px] leading-snug text-muted-foreground">
                {preset.description}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function SettingsSummaryStrip({
  text,
  meta,
}: {
  text: string;
  meta?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-info-border/75 bg-info-soft/50 px-3.5 py-2.5 text-[11.5px] text-info-foreground">
      <p className="leading-snug font-medium">{text}</p>
      {meta && (
        <div className="text-[10.5px] text-info-foreground/80 tabular-nums">
          {meta}
        </div>
      )}
    </div>
  );
}

export function SettingsSaveBar({
  dirtyCount,
  saving = false,
  disabled = false,
  errorText,
  saveLabel = "Save Settings",
  sticky = true,
  onDiscard,
  onSave,
}: {
  dirtyCount: number;
  saving?: boolean;
  disabled?: boolean;
  errorText?: string | null;
  saveLabel?: string;
  sticky?: boolean;
  onDiscard: () => void;
  onSave: () => void;
}) {
  const prefersReducedMotion = useReducedMotion();
  const visible = dirtyCount > 0 || Boolean(errorText);

  return (
    <AnimatePresence initial={false}>
      {visible && (
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={prefersReducedMotion ? undefined : { opacity: 0, y: 6 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          className={cn(
            "flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-2.5 shadow-sm",
            sticky && "sticky bottom-4 z-20",
            errorText
              ? "border-danger-border bg-danger-soft text-danger-foreground"
              : "border-warning-border bg-warning-soft text-warning-foreground",
          )}
        >
          <div className="flex items-center gap-2 text-xs">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              {errorText ? (
                errorText
              ) : (
                <>
                  <strong>{dirtyCount}</strong> unsaved change
                  {dirtyCount === 1 ? "" : "s"} — live behavior stays unchanged
                  until you save.
                </>
              )}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 text-[11px]"
              disabled={saving}
              onClick={onDiscard}
            >
              <RotateCcw className="h-3 w-3" />
              Discard
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-7 text-[11px]"
              loading={saving}
              loadingText="Saving..."
              disabled={disabled || Boolean(errorText) || dirtyCount === 0}
              onClick={onSave}
            >
              <Save className="h-3 w-3" />
              {saveLabel}
            </Button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

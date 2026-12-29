"use client";

import "@vidstack/react/player/styles/default/theme.css";
import "@vidstack/react/player/styles/default/layouts/video.css";

import { MediaPlayer, MediaProvider } from "@vidstack/react";
import {
  DefaultVideoLayout,
  defaultLayoutIcons,
} from "@vidstack/react/player/layouts/default";
import { Play } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const GUIDE_VIDEO_URL = process.env.NEXT_PUBLIC_GUIDE_VIDEO_URL;

export function VideoGuideCard({
  id = "video-guide",
  title = "Video - How To Submit Answer Key & Check Marks?",
  subtitle = "Step-by-step video guide explaining how to copy the TCS iON / Eduquity response sheet link or upload downloaded HTML file.",
  overlayTitle = "Watch Video Guide: How to Check Marks & Score on RankPulse",
  overlaySubtitle = "RankPulse पर Marks और Rank कैसे देखें?",
  compact = false,
}: {
  id?: string;
  title?: string;
  subtitle?: string;
  overlayTitle?: string;
  overlaySubtitle?: string;
  compact?: boolean;
}) {
  const [activated, setActivated] = useState(false);

  return (
    <section
      id={id}
      className={
        compact
          ? "overflow-hidden rounded-2xl border border-border bg-surface p-4 shadow-xs"
          : "overflow-hidden rounded-2xl border border-border bg-surface p-5 shadow-xs"
      }
    >
      <div className="flex items-start gap-2.5">
        <span
          className={
            compact
              ? "mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-danger text-on-solid"
              : "mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-danger text-on-solid"
          }
        >
          <Play
            className={
              compact ? "h-2.5 w-2.5 fill-current" : "h-3 w-3 fill-current"
            }
          />
        </span>
        <div>
          <h2
            className={
              compact
                ? "text-xs font-bold text-foreground"
                : "text-sm font-bold text-foreground"
            }
          >
            {title}
          </h2>
          <p
            className={
              compact
                ? "mt-0.5 text-[11px] text-muted-foreground"
                : "mt-0.5 text-xs text-muted-foreground"
            }
          >
            {subtitle}
          </p>
        </div>
      </div>

      <div
        className={
          compact
            ? "mt-3 overflow-hidden rounded-xl bg-navy"
            : "mt-4 overflow-hidden rounded-xl bg-navy"
        }
      >
        {GUIDE_VIDEO_URL && activated ? (
          <MediaPlayer
            title={overlayTitle}
            src={GUIDE_VIDEO_URL}
            autoPlay
            playsInline
            className="aspect-video w-full"
          >
            <MediaProvider />
            <DefaultVideoLayout icons={defaultLayoutIcons} />
          </MediaPlayer>
        ) : (
          <button
            type="button"
            onClick={() => {
              if (GUIDE_VIDEO_URL) {
                setActivated(true);
              } else {
                toast.info(
                  "Walkthrough video HLS stream can be configured via NEXT_PUBLIC_GUIDE_VIDEO_URL.",
                );
              }
            }}
            className={
              compact
                ? "group relative flex aspect-video w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-navy via-navy to-overlay px-4 text-center text-on-solid"
                : "group relative flex aspect-video w-full flex-col items-center justify-center gap-3 bg-gradient-to-br from-navy via-navy to-overlay px-6 text-center text-on-solid"
            }
          >
            <span
              className={
                compact
                  ? "inline-flex h-11 w-11 items-center justify-center rounded-full bg-danger text-on-solid shadow-lg transition-transform group-hover:scale-105"
                  : "inline-flex h-14 w-14 items-center justify-center rounded-full bg-danger text-on-solid shadow-lg transition-transform group-hover:scale-105"
              }
            >
              <Play
                className={
                  compact
                    ? "ml-0.5 h-5 w-5 fill-current"
                    : "ml-0.5 h-6 w-6 fill-current"
                }
              />
            </span>
            <div className="space-y-0.5">
              <p
                className={compact ? "text-xs font-bold" : "text-sm font-bold"}
              >
                {overlayTitle}
              </p>
              <p
                className={
                  compact
                    ? "text-[11px] text-on-solid/80"
                    : "text-xs text-on-solid/80"
                }
              >
                {overlaySubtitle}
              </p>
            </div>
          </button>
        )}
      </div>
    </section>
  );
}

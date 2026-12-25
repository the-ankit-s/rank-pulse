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
  overlayTitle = "Watch Video Guide: How to Check Marks & Score on RankMitra",
  overlaySubtitle = "RankMitra पर Marks और Rank कैसे देखें?",
}: {
  id?: string;
  title?: string;
  subtitle?: string;
  overlayTitle?: string;
  overlaySubtitle?: string;
}) {
  const [activated, setActivated] = useState(false);

  return (
    <section
      id={id}
      className="overflow-hidden rounded-2xl border border-border bg-surface p-5 shadow-xs"
    >
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-rose-600 text-white">
          <Play className="h-3 w-3 fill-current" />
        </span>
        <div>
          <h2 className="text-sm font-bold text-foreground">{title}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>
        </div>
      </div>

      <div className="mt-4 overflow-hidden rounded-xl bg-slate-950">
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
            className="group relative flex aspect-video w-full flex-col items-center justify-center gap-3 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 px-6 text-center text-white"
          >
            <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-rose-600 text-white shadow-lg transition-transform group-hover:scale-105">
              <Play className="ml-0.5 h-6 w-6 fill-current" />
            </span>
            <div className="space-y-1">
              <p className="text-sm font-bold">{overlayTitle}</p>
              <p className="text-xs text-slate-300">{overlaySubtitle}</p>
            </div>
          </button>
        )}
      </div>
    </section>
  );
}

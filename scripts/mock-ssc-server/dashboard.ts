import { OFFICIAL_BASE_PATH } from "./template-patcher";

/**
 * Self-contained Mock SSC CPO 2026 Developer Test Bench served at GET /.
 * Features:
 * - Dirty-state-protected Latency & Fault Sliders (immune to 2s live polling)
 * - Synced numeric inputs, colored progress tracks, quick chips & optional Auto-Apply
 * - Sliding tab pill indicator, smooth panel transitions, KPI pulses & reduced-motion support
 * - Grouped One-Click Test Scenarios with inline SVG icons & effective-state ribbon
 * - 3-step Direct Send to Rank Mitra with inline Pair previews, tags & structured result cards
 * - Candidate Inspector with Profile Hero, stacked Part bars & interactive 100-question map
 * - Live Request Log with telemetry strip, SVG latency sparkline, Hide-0 filter & CSV export
 * Zero external CDN dependencies and strict HTML escaping everywhere.
 */
export function renderMockDashboardHtml(
  origin: string,
  sampleKey: string,
): string {
  const faviconSvg = encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none"><defs><linearGradient id="rp-bg" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#1e1b4b"/><stop offset="55%" stop-color="#312e81"/><stop offset="100%" stop-color="#2563eb"/></linearGradient></defs><rect x="2" y="2" width="60" height="60" rx="16" fill="url(#rp-bg)"/><rect x="11" y="38" width="9" height="15" rx="2.5" fill="#fff" fill-opacity="0.3"/><rect x="27.5" y="28" width="9" height="25" rx="2.5" fill="#fff" fill-opacity="0.45"/><rect x="44" y="17" width="9" height="36" rx="2.5" fill="#fff" fill-opacity="0.6"/><path d="M8.5 41.5H17L24 31L31.5 40.5L40.8 20.8L48.6 25.8L54 16.5" stroke="#34d399" stroke-width="5.2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="54" cy="16.5" r="4.8" fill="#10b981"/><circle cx="54" cy="16.5" r="2.3" fill="#fff"/></svg>`,
  );

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>RankPulse · Mock SSC CPO 2026 — Test Bench</title>
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,${faviconSvg}" />
  <style>
    /* Exact RankPulse tokens synced with apps/web/src/app/globals.css (Light default + Dimmed toggle) */
    :root {
      color-scheme: light;
      --bg: #f5f7fb;
      --surface: #ffffff;
      --surface-2: #f8fafc;
      --elevated: #eef2f7;
      --border: #dde3ec;
      --border-strong: #cbd5e1;
      --fg: #0f172a;
      --sub: #64748b;
      --brand-bar: #1e1b4b;
      --brand-bar-end: #312e81;
      --footer-bg: #171936;
      --navy: #1e295d;
      --blue: #2563eb;
      --blue-strong: #1d4ed8;
      --blue-soft: #eff6ff;
      --blue-border: #bfdbfe;
      --blue-text: #1d4ed8;
      --green: #10b981;
      --green-soft: #ecfdf5;
      --green-border: #a7f3d0;
      --green-text: #065f46;
      --amber: #d97706;
      --amber-soft: #fffbeb;
      --amber-border: #fde68a;
      --amber-text: #92400e;
      --red: #e11d48;
      --red-soft: #fff1f2;
      --red-border: #fecdd3;
      --red-text: #9f1239;
      --purple: #0284c7;
      --purple-soft: #f0f9ff;
      --purple-border: #bae6fd;
      --purple-text: #075985;
      --radius: 16px;
      --radius-sm: 10px;
      --shadow: 0 1px 3px rgba(15,23,42,.05), 0 4px 14px rgba(15,23,42,.03);
      --shadow-sm: 0 1px 2px rgba(15,23,42,.05);
      --ring: 0 0 0 3px rgba(37,99,235,.22);
      --ease: cubic-bezier(.22, 1, .36, 1);
    }
    body.dimmed {
      color-scheme: dark;
      --bg: #141824;
      --surface: #1b2030;
      --surface-2: #22283b;
      --elevated: #242b3f;
      --border: #2f3850;
      --border-strong: #3e4a69;
      --fg: #d3dceb;
      --sub: #8f9bb3;
      --brand-bar: #161838;
      --brand-bar-end: #25285a;
      --footer-bg: #101326;
      --navy: #242f63;
      --blue: #5b9bff;
      --blue-strong: #3b82f6;
      --blue-soft: rgba(91,155,255,.14);
      --blue-border: rgba(91,155,255,.38);
      --blue-text: #8ab8ff;
      --green: #34d399;
      --green-soft: rgba(52,211,153,.14);
      --green-border: rgba(52,211,153,.38);
      --green-text: #6ee7b7;
      --amber: #e0a832;
      --amber-soft: rgba(224,168,50,.15);
      --amber-border: rgba(224,168,50,.4);
      --amber-text: #f5d07a;
      --red: #f06560;
      --red-soft: rgba(240,101,96,.14);
      --red-border: rgba(240,101,96,.38);
      --red-text: #ff9c98;
      --purple: #539bf5;
      --purple-soft: rgba(83,155,245,.14);
      --purple-border: rgba(83,155,245,.38);
      --purple-text: #96cbff;
      --shadow: 0 2px 10px rgba(0,0,0,.22);
      --shadow-sm: 0 1px 4px rgba(0,0,0,.18);
      --ring: 0 0 0 3px rgba(91,155,255,.28);
    }

    /* Crisp circular View Transition reveal matching RankPulse */
    ::view-transition-old(root),
    ::view-transition-new(root) {
      animation: none;
      mix-blend-mode: normal;
    }
    ::view-transition-old(root) { z-index: 1; }
    ::view-transition-new(root) { z-index: 9999; }

    * { box-sizing: border-box; }
    html { scroll-behavior: smooth; }
    body {
      margin: 0;
      display: flex;
      flex-direction: column;
      font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: var(--bg);
      color: var(--fg);
      line-height: 1.45;
      min-height: 100vh;
      transition: background-color .24s var(--ease), color .24s var(--ease);
    }
    .shell { width: 100%; max-width: 1280px; margin: 0 auto; padding: 20px 20px 44px; flex: 1; }

    /* RankPulse Deep Indigo Gradient Header Shell */
    .topbar {
      position: sticky; top: 0; z-index: 40;
      background: linear-gradient(135deg, var(--brand-bar) 0%, var(--brand-bar-end) 100%);
      color: #ffffff;
      box-shadow: 0 2px 12px rgba(15,23,42,.18);
    }
    .topbar::after {
      content: ""; display: block; height: 2px;
      background: linear-gradient(90deg, #2563eb, #10b981, #34d399);
    }
    .topbar-inner {
      max-width: 1280px; margin: 0 auto; padding: 11px 20px;
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px;
    }
    .brand { display: flex; align-items: center; gap: 11px; min-width: 0; }
    .rp-mark { width: 38px; height: 38px; border-radius: 11px; flex-shrink: 0; display: block; box-shadow: 0 2px 8px rgba(0,0,0,.22); }
    .brand-title { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; }
    .rp-word { font-size: 16px; font-weight: 850; letter-spacing: -.02em; color: #fff; }
    .rp-dot { color: #34d399; }
    .rp-bench-tag {
      font-size: 9.5px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase;
      padding: 2px 7px; border-radius: 999px;
      background: rgba(255,255,255,.14); border: 1px solid rgba(255,255,255,.24); color: #e2e8f0;
    }
    .topbar-sub {
      margin: 1px 0 0; font-size: 11px; color: rgba(226,232,240,.82);
      display: flex; flex-wrap: wrap; align-items: center; gap: 6px;
    }
    .topbar-sub code {
      background: rgba(255,255,255,.12); color: #fff; border: 1px solid rgba(255,255,255,.18);
      padding: 0 5px; border-radius: 5px; font-size: 10.5px;
    }
    .dot-live {
      width: 8px; height: 8px; border-radius: 50%; background: #34d399;
      box-shadow: 0 0 0 3px rgba(52,211,153,.28);
      animation: livePulse 2s ease-in-out infinite;
      flex-shrink: 0; display: inline-block;
    }
    .dot-live.paused { background: #fbbf24; box-shadow: 0 0 0 3px rgba(251,191,36,.28); animation: none; }
    .dot-sm { width: 7px; height: 7px; border-radius: 50%; display: inline-block; flex-shrink: 0; }
    @keyframes livePulse { 0%,100%{transform:scale(1);opacity:1} 50%{transform:scale(.82);opacity:.55} }

    .top-btn {
      display: inline-flex; align-items: center; gap: 5px;
      border-radius: 9px; padding: 5.5px 10px; font-size: 11.4px; font-weight: 660;
      border: 1px solid rgba(255,255,255,.2); background: rgba(255,255,255,.1); color: #f8fafc;
      cursor: pointer; text-decoration: none; white-space: nowrap;
      transition: background .16s var(--ease), border-color .16s var(--ease), transform .12s var(--ease);
    }
    .top-btn svg { width: 13px; height: 13px; flex-shrink: 0; }
    .top-btn:hover { background: rgba(255,255,255,.19); border-color: rgba(255,255,255,.36); text-decoration: none; }
    .top-btn:active { transform: scale(.96); }
    .top-btn-danger { background: rgba(225,29,72,.22); border-color: rgba(253,164,175,.4); color: #ffe4e6; }
    .top-btn-danger:hover { background: rgba(225,29,72,.35); border-color: rgba(253,164,175,.65); }
    .theme-pill {
      display: inline-flex; align-items: center; gap: 6px;
      border-radius: 999px; padding: 5px 11px; font-size: 11.4px; font-weight: 700;
      border: 1px solid rgba(255,255,255,.26); background: rgba(255,255,255,.15); color: #fff;
      cursor: pointer; transition: background .16s var(--ease), transform .12s var(--ease);
    }
    .theme-pill:hover { background: rgba(255,255,255,.24); }
    .theme-pill:active { transform: scale(.95); }
    .theme-pill svg { width: 13px; height: 13px; }
    .topbar .pill { border-color: rgba(255,255,255,.22); }
    .topbar .p-green { background: rgba(16,185,129,.22); color: #a7f3d0; }
    .topbar .p-blue { background: rgba(59,130,246,.24); color: #dbeafe; }
    .topbar .p-amber { background: rgba(217,119,6,.26); color: #fde68a; }
    .topbar .p-red { background: rgba(225,29,72,.28); color: #fecdd3; }

    h1 { margin: 0; font-size: 16px; font-weight: 800; letter-spacing: -.015em; }
    h2 { margin: 0 0 3px; font-size: 14.5px; font-weight: 750; letter-spacing: -.01em; color: var(--fg); }
    h3 { margin: 0 0 8px; font-size: 11px; font-weight: 750; text-transform: uppercase; letter-spacing: .06em; color: var(--sub); }
    .sub { color: var(--sub); font-size: 12px; margin: 0; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, monospace; }
    .tnum { font-variant-numeric: tabular-nums; }
    .row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .between { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }

    /* KPI Strip — Clean RankPulse Bento Cards with Top Accent Strips */
    .kpi-strip { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px; margin-bottom: 16px; }
    .kpi {
      position: relative; overflow: hidden;
      background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius);
      padding: 14px 16px; box-shadow: var(--shadow-sm);
      transition: border-color .2s var(--ease), transform .2s var(--ease);
    }
    .kpi:hover { border-color: var(--border-strong); transform: translateY(-1px); }
    .kpi-accent { position: absolute; top: 0; left: 0; right: 0; height: 3px; background: var(--blue); }
    .kpi-accent.is-green { background: var(--green); }
    .kpi-accent.is-amber { background: var(--amber); }
    .kpi-accent.is-info { background: var(--purple); }
    .kpi-lbl { font-size: 10.5px; color: var(--sub); text-transform: uppercase; letter-spacing: .055em; font-weight: 700; display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .kpi-val { font-size: 21px; font-weight: 820; font-variant-numeric: tabular-nums; margin-top: 4px; letter-spacing: -.02em; display: inline-block; color: var(--fg); }
    .kpi-sub { font-size: 11px; color: var(--sub); margin-top: 3px; }
    @keyframes kpiPop { 0%{transform:scale(1)} 35%{transform:scale(1.06);color:var(--blue)} 100%{transform:scale(1)} }
    .kpi-pop { animation: kpiPop .36s var(--ease); }

    /* Sliding Pill Tabs */
    .tabs {
      position: relative;
      display: inline-flex; flex-wrap: wrap; gap: 2px; padding: 4px;
      background: var(--surface); border: 1px solid var(--border); border-radius: 13px;
      margin-bottom: 16px; max-width: 100%; box-shadow: var(--shadow-sm);
    }
    .tab-pill {
      position: absolute; top: 4px; left: 0; height: calc(100% - 8px);
      background: var(--blue);
      border-radius: 9px; z-index: 0;
      box-shadow: 0 2px 8px rgba(37,99,235,.22);
      transition: transform .28s var(--ease), width .28s var(--ease), opacity .2s ease;
      pointer-events: none; opacity: 0;
    }
    .tab-btn {
      position: relative; z-index: 1;
      display: inline-flex; align-items: center; gap: 6px;
      border: 0; background: transparent; color: var(--sub); font-size: 12.2px; font-weight: 660;
      padding: 7.5px 14px; border-radius: 9px; cursor: pointer;
      transition: color .2s var(--ease);
    }
    .tab-btn:hover { color: var(--fg); }
    .tab-btn:focus-visible { outline: none; box-shadow: var(--ring); }
    .tab-btn.active { color: #ffffff; }
    .tab-btn svg { width: 14px; height: 14px; flex-shrink: 0; }
    .tab-badge {
      font-size: 10px; font-weight: 760; padding: 1px 6px; border-radius: 999px;
      background: var(--elevated); color: var(--fg); font-variant-numeric: tabular-nums;
    }
    .tab-btn.active .tab-badge { background: rgba(255,255,255,.22); color: #fff; }

    .tab-panel { display: none; }
    .tab-panel.active { display: block; animation: panelEnter .26s var(--ease); }
    @keyframes panelEnter { from{opacity:0;transform:translateY(8px)} to{opacity:1;transform:none} }

    /* Cards & Grids */
    .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(410px, 1fr)); gap: 16px; }
    .grid-4 { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px; }
    .card {
      background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius);
      padding: 18px 20px; box-shadow: var(--shadow); margin-bottom: 16px;
      transition: border-color .2s var(--ease);
    }
    .card-tight { padding: 12px 14px; margin-bottom: 12px; }
    .card-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 10px; margin-bottom: 13px; }

    /* Buttons */
    .btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 6px;
      background: var(--surface); color: var(--fg); border: 1px solid var(--border); border-radius: var(--radius-sm);
      padding: 6.5px 12px; font-size: 12px; font-weight: 650; cursor: pointer;
      transition: border-color .16s var(--ease), background-color .16s var(--ease), transform .12s var(--ease), box-shadow .16s var(--ease);
      text-decoration: none; white-space: nowrap;
    }
    .btn svg { width: 13.5px; height: 13.5px; flex-shrink: 0; }
    .btn:hover { border-color: var(--blue-border); background: var(--elevated); }
    .btn:active { transform: scale(.96); }
    .btn:focus-visible { outline: none; box-shadow: var(--ring); }
    .btn:disabled { opacity: .45; cursor: not-allowed; transform: none; }
    .btn-primary { background: var(--blue); border-color: var(--blue); color: #ffffff; box-shadow: 0 2px 6px rgba(37,99,235,.2); }
    .btn-primary:hover { background: var(--blue-strong); border-color: var(--blue-strong); }
    .btn-green { background: var(--green-soft); border-color: var(--green-border); color: var(--green-text); }
    .btn-green:hover { filter: brightness(.97); border-color: var(--green); }
    .btn-amber { background: var(--amber-soft); border-color: var(--amber-border); color: var(--amber-text); }
    .btn-danger { background: var(--red-soft); border-color: var(--red-border); color: var(--red-text); }
    .btn-danger:hover { filter: brightness(.97); border-color: var(--red); }
    .btn-sm { padding: 5px 10px; font-size: 11.4px; border-radius: 8px; }
    .btn-xs { padding: 3px 7.5px; font-size: 10.6px; border-radius: 7px; }

    /* Pills (high-contrast accessible semantic tokens) */
    .pill {
      display: inline-flex; align-items: center; gap: 5px;
      font-size: 10.3px; font-weight: 740; padding: 2.5px 8.5px; border-radius: 999px;
      border: 1px solid transparent; white-space: nowrap; letter-spacing: .012em;
    }
    .p-green { background: var(--green-soft); color: var(--green-text); border-color: var(--green-border); }
    .p-amber { background: var(--amber-soft); color: var(--amber-text); border-color: var(--amber-border); }
    .p-red { background: var(--red-soft); color: var(--red-text); border-color: var(--red-border); }
    .p-blue { background: var(--blue-soft); color: var(--blue-text); border-color: var(--blue-border); }
    .p-purple { background: var(--purple-soft); color: var(--purple-text); border-color: var(--purple-border); }
    .p-muted { background: var(--elevated); color: var(--sub); border-color: var(--border); }

    /* Inputs & Switches */
    input[type="text"], input[type="number"], select {
      background: var(--surface); color: var(--fg); border: 1px solid var(--border); border-radius: 9px;
      padding: 6.5px 10px; font-size: 12px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      transition: border-color .16s ease, box-shadow .16s ease;
    }
    input[type="text"]:focus, input[type="number"]:focus, select:focus {
      outline: none; border-color: var(--blue); box-shadow: var(--ring);
    }
    .switch { position: relative; display: inline-flex; align-items: center; cursor: pointer; gap: 7px; font-size: 11.8px; font-weight: 630; user-select: none; }
    .switch input { position: absolute; opacity: 0; width: 0; height: 0; }
    .switch-track {
      width: 34px; height: 19px; border-radius: 999px; background: var(--elevated); border: 1px solid var(--border-strong);
      position: relative; transition: background .2s var(--ease), border-color .2s var(--ease); flex-shrink: 0;
    }
    .switch-track::after {
      content: ""; position: absolute; top: 2px; left: 2px; width: 13px; height: 13px; border-radius: 50%;
      background: var(--sub); transition: transform .22s var(--ease), background .2s ease;
    }
    .switch input:checked + .switch-track { background: var(--blue); border-color: var(--blue); }
    .switch input:checked + .switch-track::after { transform: translateX(15px); background: #fff; }
    .switch input:focus-visible + .switch-track { box-shadow: var(--ring); }

    /* RankPulse Developer Footer */
    .rp-footer {
      background: var(--footer-bg);
      color: rgba(226,232,240,.85);
      border-top: 1px solid rgba(255,255,255,.08);
      padding: 20px;
      margin-top: auto;
    }
    .rp-footer-inner {
      max-width: 1280px; margin: 0 auto;
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 14px;
      font-size: 11.5px;
    }
    .rp-footer a { color: #cbd5e1; text-decoration: none; font-weight: 600; transition: color .15s ease; }
    .rp-footer a:hover { color: #34d399; text-decoration: none; }

    /* Effective State Ribbon */
    .state-ribbon {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px;
      padding: 10px 13px; border-radius: 10px; border: 1px solid var(--border);
      background: var(--surface-2); margin-bottom: 14px; font-size: 11.8px;
    }

    /* Grouped Scenario Presets */
    .preset-group { margin-top: 14px; }
    .preset-group:first-of-type { margin-top: 4px; }
    .preset-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(225px, 1fr)); gap: 10px; }
    .preset {
      position: relative; overflow: hidden;
      background: var(--surface-2); border: 1px solid var(--border); border-radius: 11px;
      padding: 12px 13px; text-align: left; cursor: pointer; color: var(--fg);
      transition: border-color .18s var(--ease), transform .18s var(--ease), background .18s var(--ease), box-shadow .18s var(--ease);
    }
    .preset:hover { border-color: var(--blue); transform: translateY(-2px); box-shadow: var(--shadow-sm); }
    .preset:active { transform: translateY(0) scale(.985); }
    .preset:focus-visible { outline: none; box-shadow: var(--ring); }
    .preset.active {
      border-color: var(--blue);
      background: var(--blue-soft);
      box-shadow: 0 0 0 1px var(--blue), 0 6px 18px rgba(37,99,235,.18);
    }
    .preset-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .preset-ico {
      width: 28px; height: 28px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center;
      background: var(--elevated); color: var(--fg); flex-shrink: 0;
    }
    .preset-ico svg { width: 15px; height: 15px; }
    .preset-check {
      position: absolute; top: 9px; right: 9px; width: 18px; height: 18px; border-radius: 50%;
      background: var(--blue); color: #fff; display: flex; align-items: center; justify-content: center;
      opacity: 0; transform: scale(.5); transition: opacity .18s var(--ease), transform .24s var(--ease);
    }
    .preset.active .preset-check { opacity: 1; transform: scale(1); }
    .preset strong { display: block; font-size: 12.6px; margin-top: 8px; letter-spacing: -.005em; }
    .preset span.d { display: block; font-size: 11px; color: var(--sub); margin-top: 2px; }

    /* Stepper Workflow for Direct Send */
    .step-block {
      border: 1px solid var(--border); border-radius: 10px; background: var(--surface-2);
      padding: 11px 12px; margin-bottom: 10px;
    }
    .step-title { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; font-size: 11.5px; font-weight: 720; }
    .step-num {
      display: inline-flex; align-items: center; justify-content: center;
      width: 19px; height: 19px; border-radius: 50%; background: var(--blue-soft); color: var(--blue);
      font-size: 10.5px; font-weight: 800; margin-right: 6px;
    }
    .pair-mini-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap: 7px; margin-bottom: 8px; }
    .pair-mini {
      padding: 7px 9px; border-radius: 8px; border: 1px solid var(--border); background: var(--bg); font-size: 11px;
    }
    .rm-results { display: flex; flex-direction: column; gap: 7px; max-height: 240px; overflow: auto; }
    .rm-res-card {
      padding: 9px 11px; border-radius: 9px; border: 1px solid var(--border); background: var(--bg);
      font-size: 11.3px; animation: panelEnter .22s var(--ease);
    }
    .rm-res-card details { margin-top: 6px; }
    .rm-res-card summary { cursor: pointer; color: var(--sub); font-size: 10.8px; user-select: none; }
    .rm-res-card pre {
      margin: 6px 0 0; padding: 7px; background: var(--surface); border-radius: 6px;
      font-family: ui-monospace, monospace; font-size: 10.5px; overflow: auto; max-height: 120px;
    }

    /* Upgraded Range Sliders */
    .dirty-banner {
      display: none; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;
      padding: 9px 12px; margin-bottom: 12px; border-radius: 10px;
      background: var(--amber-soft); border: 1px solid rgba(227,168,38,.45); color: var(--amber);
      font-size: 11.8px; font-weight: 660;
      animation: panelEnter .2s var(--ease);
    }
    .dirty-banner.show { display: flex; }
    .slider-card {
      padding: 10px 12px; border: 1px solid var(--border); border-radius: 10px;
      background: var(--surface-2); margin-bottom: 9px;
      transition: border-color .18s ease, background .18s ease;
    }
    .slider-card.is-dirty { border-color: rgba(227,168,38,.6); background: color-mix(in srgb, var(--amber-soft) 35%, var(--surface-2)); }
    .slider-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 7px; }
    .slider-title { font-size: 12.2px; font-weight: 680; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .slider-input-wrap { display: inline-flex; align-items: center; gap: 4px; }
    .slider-num { width: 72px; padding: 3.5px 6px !important; text-align: right; font-variant-numeric: tabular-nums; font-size: 11.5px !important; }
    input[type="range"].fx-range {
      -webkit-appearance: none; appearance: none;
      width: 100%; height: 7px; border-radius: 999px; outline: none; cursor: pointer;
      background: linear-gradient(to right, var(--track-col, var(--blue)) 0%, var(--track-col, var(--blue)) var(--pct, 0%), var(--elevated) var(--pct, 0%), var(--elevated) 100%);
      border: 1px solid var(--border);
    }
    input[type="range"].fx-range::-webkit-slider-thumb {
      -webkit-appearance: none; appearance: none;
      width: 17px; height: 17px; border-radius: 50%;
      background: #fff; border: 2.5px solid var(--track-col, var(--blue));
      box-shadow: 0 2px 6px rgba(0,0,0,.28);
      transition: transform .14s var(--ease), box-shadow .14s ease;
    }
    input[type="range"].fx-range::-webkit-slider-thumb:hover { transform: scale(1.14); }
    input[type="range"].fx-range:active::-webkit-slider-thumb { transform: scale(1.22); box-shadow: 0 0 0 5px color-mix(in srgb, var(--track-col, var(--blue)) 24%, transparent); }
    input[type="range"].fx-range::-moz-range-thumb {
      width: 17px; height: 17px; border-radius: 50%;
      background: #fff; border: 2.5px solid var(--track-col, var(--blue));
      box-shadow: 0 2px 6px rgba(0,0,0,.28);
      transition: transform .14s var(--ease);
    }
    input[type="range"].fx-range:focus-visible { box-shadow: var(--ring); }
    .slider-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; margin-top: 6px; }
    .slider-hint { font-size: 10.6px; color: var(--sub); }
    .chip-row { display: inline-flex; flex-wrap: wrap; gap: 4px; }
    .q-chip {
      border: 1px solid var(--border); background: var(--bg); color: var(--sub);
      border-radius: 6px; padding: 1.5px 6px; font-size: 10.2px; font-weight: 660;
      font-family: ui-monospace, monospace; cursor: pointer; transition: .12s ease;
    }
    .q-chip:hover { border-color: var(--blue); color: var(--fg); }
    .q-chip.active { background: var(--blue-soft); border-color: var(--blue); color: var(--blue); }

    .toggle-box {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      padding: 9px 11px; border: 1px solid var(--border); border-radius: 9px;
      background: var(--surface-2); margin-bottom: 8px; font-size: 12px;
      transition: border-color .16s ease;
    }
    .toggle-box.is-dirty { border-color: rgba(227,168,38,.6); }
    .url-row {
      display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
      padding: 8px 11px; border: 1px solid var(--border); border-radius: 9px; background: var(--bg);
      font-family: ui-monospace, monospace; font-size: 11px; margin-bottom: 7px; word-break: break-all;
    }
    .chip-x {
      display: inline-flex; align-items: center; gap: 6px; padding: 3px 9px; border-radius: 999px;
      background: var(--purple-soft); color: var(--purple); border: 1px solid rgba(167,139,250,.35);
      font-size: 11px; font-family: ui-monospace, monospace; margin: 0 5px 5px 0;
    }
    .chip-x button { border: 0; background: none; color: inherit; cursor: pointer; font-weight: 800; padding: 0 2px; }

    /* Candidate Inspector */
    .cand-hero {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px;
      padding: 15px 16px; border-radius: 12px;
      background: linear-gradient(135deg, var(--surface-2), color-mix(in srgb, var(--blue-soft) 55%, var(--surface-2)));
      border: 1px solid var(--border); margin-bottom: 14px;
    }
    .cand-id { display: flex; align-items: center; gap: 13px; min-width: 240px; }
    /* RankPulse-harmonized avatar */
    .avatar {
      width: 48px; height: 48px; border-radius: 13px; flex-shrink: 0;
      background: linear-gradient(135deg, var(--brand-bar-end), var(--blue));
      color: #fff; font-weight: 820; font-size: 17px; display: flex; align-items: center; justify-content: center;
      box-shadow: 0 4px 12px rgba(37,99,235,.22);
    }
    .cand-kpis { display: flex; flex-wrap: wrap; gap: 9px; }
    .cand-stat {
      min-width: 92px; padding: 8px 11px; border-radius: 10px; background: var(--surface); border: 1px solid var(--border);
      text-align: right;
    }
    .cand-stat .l { font-size: 10px; text-transform: uppercase; letter-spacing: .04em; color: var(--sub); font-weight: 700; }
    .cand-stat .v { font-size: 17px; font-weight: 820; font-variant-numeric: tabular-nums; margin-top: 1px; }
    .part-bar { display: flex; height: 6px; border-radius: 999px; overflow: hidden; background: var(--elevated); margin: 7px 0 9px; }
    .part-bar > div { height: 100%; transition: width .35s var(--ease); }
    .q-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 4.5px; }
    .q-cell {
      aspect-ratio: 1; border-radius: 6px; display: flex; align-items: center; justify-content: center;
      font-size: 10.2px; font-weight: 750; font-family: ui-monospace, monospace; color: #fff;
      border: 0; cursor: pointer; padding: 0;
      transition: transform .13s var(--ease), box-shadow .13s ease, filter .13s ease;
    }
    .q-cell:hover { transform: scale(1.1); filter: brightness(1.08); z-index: 2; }
    .q-cell:focus-visible { outline: none; box-shadow: var(--ring); }
    .q-RIGHT { background: var(--green); }
    .q-WRONG { background: var(--red); }
    .q-UNATTEMPTED { background: #64748b; }
    .q-BONUS { background: #d97706; }
    .q-DROPPED { background: #475569; text-decoration: line-through; }
    .q-changed { box-shadow: inset 0 0 0 2px #fff, 0 0 0 2px var(--blue); }
    .q-selected { transform: scale(1.12); box-shadow: 0 0 0 2.5px var(--fg), 0 4px 12px rgba(0,0,0,.35); z-index: 3; }
    .q-detail {
      margin: 12px 0 14px; padding: 11px 14px; border-radius: 10px;
      border: 1px solid var(--blue); background: var(--blue-soft);
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px;
      animation: panelEnter .2s var(--ease);
    }

    /* Traffic Telemetry & Table */
    .telemetry-grid { display: grid; grid-template-columns: repeat(4, minmax(110px, 1fr)) minmax(220px, 1.8fr); gap: 10px; margin-bottom: 12px; }
    @media (max-width: 900px) { .telemetry-grid { grid-template-columns: repeat(2, 1fr); } }
    .spark-card {
      background: var(--surface-2); border: 1px solid var(--border); border-radius: 10px;
      padding: 8px 12px; display: flex; flex-direction: column; justify-content: space-between;
    }
    .spark-svg { width: 100%; height: 34px; display: block; }
    .dist-bar { display: flex; height: 9px; border-radius: 999px; overflow: hidden; background: var(--elevated); margin-top: 7px; }
    .dist-seg { height: 100%; transition: width .35s var(--ease); }
    .filter-pill {
      display: inline-flex; align-items: center; gap: 5px;
      border: 1px solid var(--border); background: var(--bg); color: var(--sub);
      border-radius: 999px; padding: 3.5px 10px; font-size: 11px; font-weight: 660; cursor: pointer;
      transition: border-color .14s ease, background .14s ease, color .14s ease;
    }
    .filter-pill:hover { border-color: var(--blue); color: var(--fg); }
    .filter-pill.active { background: var(--blue); border-color: var(--blue); color: #fff; }
    .filter-pill.active .dot-sm { background: #fff !important; }
    .lat-wrap { display: inline-flex; align-items: center; gap: 7px; min-width: 92px; }
    .lat-bar { width: 42px; height: 5px; border-radius: 999px; background: var(--elevated); overflow: hidden; }
    .lat-fill { height: 100%; border-radius: 999px; }

    .table-wrap { max-height: 430px; overflow: auto; border: 1px solid var(--border); border-radius: 10px; background: var(--bg); }
    table { width: 100%; border-collapse: collapse; font-size: 11.6px; }
    th {
      position: sticky; top: 0; z-index: 2; background: var(--elevated);
      color: var(--sub); font-size: 10.2px; text-transform: uppercase; letter-spacing: .045em;
      padding: 8.5px 10px; text-align: left; border-bottom: 1px solid var(--border);
    }
    td { padding: 7.5px 10px; border-bottom: 1px solid var(--border); vertical-align: middle; }
    tr:last-child td { border-bottom: 0; }
    tr.clickable:hover td { background: var(--surface-2); cursor: pointer; }
    .log-box {
      background: var(--bg); border: 1px solid var(--border); border-radius: 9px;
      padding: 10px 11px; font-family: ui-monospace, monospace; font-size: 11.2px;
      max-height: 220px; overflow: auto; white-space: pre-wrap; word-break: break-word;
    }
    .empty-state { text-align: center; padding: 30px 16px; color: var(--sub); font-size: 12.2px; }

    a { color: var(--blue); text-decoration: none; }
    a:hover { text-decoration: underline; }
    code { font-family: ui-monospace, monospace; background: var(--elevated); padding: 1px 5px; border-radius: 4.5px; font-size: 11px; }
    .toast {
      position: fixed; bottom: 20px; right: 20px; z-index: 99;
      background: var(--fg); color: var(--bg); padding: 9.5px 14px; border-radius: 10px;
      font-size: 12px; font-weight: 680; opacity: 0; transform: translateY(8px) scale(.97);
      pointer-events: none; transition: opacity .2s var(--ease), transform .24s var(--ease); box-shadow: var(--shadow);
    }
    .toast.show { opacity: 1; transform: translateY(0) scale(1); }

    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation-duration: .001ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: .001ms !important;
        scroll-behavior: auto !important;
      }
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <div class="brand">
        <svg class="rp-mark" viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="hdr-bg" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#1e1b4b" />
              <stop offset="55%" stop-color="#312e81" />
              <stop offset="100%" stop-color="#2563eb" />
            </linearGradient>
            <linearGradient id="hdr-sheen" x1="32" y1="2" x2="32" y2="30" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#ffffff" stop-opacity="0.22" />
              <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
            </linearGradient>
          </defs>
          <rect x="2" y="2" width="60" height="60" rx="16" fill="url(#hdr-bg)" />
          <rect x="2.75" y="2.75" width="58.5" height="58.5" rx="15.25" stroke="#ffffff" stroke-opacity="0.22" stroke-width="1.5" />
          <rect x="2" y="2" width="60" height="28" rx="16" fill="url(#hdr-sheen)" />
          <rect x="11" y="38" width="9" height="15" rx="2.5" fill="#ffffff" fill-opacity="0.28" />
          <rect x="27.5" y="28" width="9" height="25" rx="2.5" fill="#ffffff" fill-opacity="0.42" />
          <rect x="44" y="17" width="9" height="36" rx="2.5" fill="#ffffff" fill-opacity="0.56" />
          <path d="M8.5 41.5H17L24 31L31.5 40.5L40.8 20.8L48.6 25.8L54 16.5" stroke="#34d399" stroke-width="5.2" stroke-linecap="round" stroke-linejoin="round" />
          <circle cx="54" cy="16.5" r="4.8" fill="#10b981" />
          <circle cx="54" cy="16.5" r="2.3" fill="#ffffff" />
        </svg>
        <div>
          <div class="brand-title">
            <span class="rp-word">RankPulse<span class="rp-dot">.</span></span>
            <span class="rp-bench-tag">Testing Dashboard</span>
            <span id="topModePill" class="pill p-green">TENTATIVE</span>
            <span id="topTplPill" class="pill p-blue">4/4 templates</span>
            <span id="topDirtyPill" class="pill p-amber" style="display:none;">Unsaved draft</span>
          </div>
          <p class="topbar-sub">
            <span id="liveDot" class="dot-live" title="Live polling active"></span>
            <span>CPO 2026 RankMitra Bench · CPO 2025 Lab &amp; Mock SSC</span>
            <span>·</span>
            <code>${origin}</code>
          </p>
        </div>
      </div>
      <div class="row" style="gap:6px;">
        <a class="top-btn" href="http://localhost:3000" target="_blank" rel="noopener noreferrer">Open App</a>
        <a class="top-btn" href="http://localhost:3000/admin/queue" target="_blank" rel="noopener noreferrer">Queue</a>
        <button class="top-btn" id="btnPausePoll">Pause Live</button>
        <button class="top-btn" id="btnRunChecks">Self-Test</button>
        <button class="top-btn" id="btnResetHits">Clear Hits</button>
        <button class="top-btn top-btn-danger" id="btnResetAll">Normal Mode</button>
        <button class="theme-pill" id="btnTheme" aria-label="Toggle Light or Dimmed theme">
          <svg id="icoTheme" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
          <span id="lblTheme">Dimmed</span>
        </button>
      </div>
    </div>
  </header>

  <main class="shell">
    <!-- Persistent KPI Strip -->
    <section class="kpi-strip" aria-label="Live server summary">
      <div class="kpi">
        <span class="kpi-accent"></span>
        <div class="kpi-lbl">Total Requests</div>
        <div class="kpi-val" id="kpiHits">0</div>
        <div class="kpi-sub" id="kpiHitsSub">Ready for traffic</div>
      </div>
      <div class="kpi">
        <span class="kpi-accent is-green"></span>
        <div class="kpi-lbl">Active Key Mode</div>
        <div class="kpi-val" id="kpiMode" style="font-size:17.5px;">TENTATIVE</div>
        <div class="kpi-sub" id="kpiOverrides">0 custom overrides</div>
      </div>
      <div class="kpi">
        <span class="kpi-accent is-amber"></span>
        <div class="kpi-lbl">Delay &amp; Faults</div>
        <div class="kpi-val" id="kpiFaults" style="font-size:15.5px;">0ms · Healthy</div>
        <div class="kpi-sub" id="kpiFlags">Clean HTML</div>
      </div>
      <div class="kpi">
        <span class="kpi-accent is-info"></span>
        <div class="kpi-lbl">Outcome Distribution</div>
        <div class="kpi-val" id="kpiOkPct" style="font-size:17.5px;">100%</div>
        <div class="dist-bar" id="distBar"></div>
      </div>
    </section>

    <!-- Animated Sliding Pill Navigation -->
    <nav class="tabs" id="tabBar" role="tablist" aria-label="Dashboard sections">
      <div class="tab-pill" id="tabPill"></div>
      <button class="tab-btn active" role="tab" aria-selected="true" data-tab="scenarios">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
        Scenarios
      </button>
      <button class="tab-btn" role="tab" aria-selected="false" data-tab="keylab">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/></svg>
        Key &amp; Quorum Lab
      </button>
      <button class="tab-btn" role="tab" aria-selected="false" data-tab="chaos">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>
        Chaos &amp; Security
      </button>
      <button class="tab-btn" role="tab" aria-selected="false" data-tab="candidates">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
        Candidate Inspector
      </button>
      <button class="tab-btn" role="tab" aria-selected="false" data-tab="discovery">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><path d="M11 8v6"/><path d="M8 11h6"/></svg>
        Discovery Lab
      </button>
      <button class="tab-btn" role="tab" aria-selected="false" data-tab="traffic">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
        Live Traffic <span class="tab-badge" id="tabLogCount">0</span>
      </button>
      <button class="tab-btn" role="tab" aria-selected="false" data-tab="testing">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6"/><path d="M10 3v6.5L4.8 18.2A2 2 0 0 0 6.5 21h11a2 2 0 0 0 1.7-2.8L14 9.5V3"/></svg>
        Testing Lab
      </button>
    </nav>

    <!-- TAB 1: SCENARIOS & DIRECT INTEGRATION -->
    <section class="tab-panel active" id="panel-scenarios">
      <div class="card">
        <div class="card-head">
          <div>
            <h2>One-Click Test Scenarios</h2>
            <p class="sub">Switch the entire mock server cleanly between normal, revised final-key, outage, and security modes.</p>
          </div>
          <span class="pill p-blue" id="activePresetLbl">Healthy Tentative Key</span>
        </div>

        <div class="state-ribbon" id="effectiveRibbon">
          <div class="row" style="gap:10px;">
            <span><strong>Server Effective State:</strong></span>
            <span class="pill p-green" id="ribKey">Key: TENTATIVE</span>
            <span class="pill p-muted" id="ribDelay">Delay: 0ms</span>
            <span class="pill p-muted" id="ribFaults">Faults: None</span>
            <span class="pill p-muted" id="ribFlags">HTML: Clean</span>
          </div>
          <span class="sub">Resets previous faults cleanly on click</span>
        </div>

        <div id="presetGrid">
          <div class="preset-group">
            <h3>Key Revisions &amp; Quorum</h3>
            <div class="preset-grid">
              <button class="preset" data-preset="healthy">
                <span class="preset-check">✓</span>
                <div class="preset-top"><span class="preset-ico" style="background:var(--green-soft);color:var(--green);"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg></span><span class="pill p-green">NORMAL</span></div>
                <strong>Healthy Tentative Key</strong><span class="d">Baseline 200 HTML, original SSC keys</span>
              </button>
              <button class="preset" data-preset="final_clean">
                <span class="preset-check">✓</span>
                <div class="preset-top"><span class="preset-ico" style="background:var(--blue-soft);color:var(--blue);"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></span><span class="pill p-blue">AUTO-SYNC</span></div>
                <strong>Final Key (Clean 3 Qs)</strong><span class="d">Q3→2, Q28→BONUS, Q55→DROPPED</span>
              </button>
              <button class="preset" data-preset="conflict">
                <span class="preset-check">✓</span>
                <div class="preset-top"><span class="preset-ico" style="background:var(--amber-soft);color:var(--amber);"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/></svg></span><span class="pill p-amber">ALERT</span></div>
                <strong>Key Conflict Split</strong><span class="d">Q4 splits Opt 1 vs 4 across pair</span>
              </button>
              <button class="preset" data-preset="mass_flip">
                <span class="preset-check">✓</span>
                <div class="preset-top"><span class="preset-ico" style="background:var(--red-soft);color:var(--red);"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg></span><span class="pill p-red">BRAKE</span></div>
                <strong>Mass Flip (25% Held)</strong><span class="d">Flips Q1–Q25 to trip 15% safety cap</span>
              </button>
            </div>
          </div>

          <div class="preset-group">
            <h3>Latency, Outages &amp; Faults</h3>
            <div class="preset-grid">
              <button class="preset" data-preset="slow">
                <span class="preset-check">✓</span>
                <div class="preset-top"><span class="preset-ico" style="background:var(--amber-soft);color:var(--amber);"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg></span><span class="pill p-amber">QUEUE</span></div>
                <strong>Slow Load (+3s Delay)</strong><span class="d">Tests polite waiting &amp; backoff</span>
              </button>
              <button class="preset" data-preset="outage">
                <span class="preset-check">✓</span>
                <div class="preset-top"><span class="preset-ico" style="background:var(--red-soft);color:var(--red);"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M18.36 6.64a9 9 0 1 1-12.73 0"/><line x1="12" y1="2" x2="12" y2="12"/></svg></span><span class="pill p-red">BREAKER</span></div>
                <strong>Outage (50% HTTP 503)</strong><span class="d">Trips host circuit breaker</span>
              </button>
              <button class="preset" data-preset="rate_limit">
                <span class="preset-check">✓</span>
                <div class="preset-top"><span class="preset-ico" style="background:var(--red-soft);color:var(--red);"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><path d="M12 12 16 8"/><path d="M8 16h8"/></svg></span><span class="pill p-red">AIMD</span></div>
                <strong>Throttle (50% HTTP 429)</strong><span class="d">Halves live worker concurrency</span>
              </button>
              <button class="preset" data-preset="busy_cutoff">
                <span class="preset-check">✓</span>
                <div class="preset-top"><span class="preset-ico" style="background:var(--amber-soft);color:var(--amber);"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><line x1="9" y1="15" x2="15" y2="15"/></svg></span><span class="pill p-amber">GATE</span></div>
                <strong>Fake 200 Busy + Cut-Off</strong><span class="d">40% busy, 40% truncated sheet</span>
              </button>
              <button class="preset" data-preset="wrong_board">
                <span class="preset-check">✓</span>
                <div class="preset-top"><span class="preset-ico" style="background:var(--amber-soft);color:var(--amber);"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></span><span class="pill p-amber">PARSER</span></div>
                <strong>Portal Login HTML</strong><span class="d">Triggers failure capture (&gt;2%)</span>
              </button>
            </div>
          </div>

          <div class="preset-group">
            <h3>Security &amp; Anti-Spoofing</h3>
            <div class="preset-grid">
              <button class="preset" data-preset="tamper">
                <span class="preset-check">✓</span>
                <div class="preset-top"><span class="preset-ico" style="background:var(--red-soft);color:var(--red);"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><line x1="9" y1="9" x2="15" y2="15"/><line x1="15" y1="9" x2="9" y2="15"/></svg></span><span class="pill p-red">ANTI-SPOOF</span></div>
                <strong>Tampered Chosen Opt</strong><span class="d">Flips Q1 chosen to reject vote</span>
              </button>
              <button class="preset" data-preset="xss">
                <span class="preset-check">✓</span>
                <div class="preset-top"><span class="preset-ico" style="background:var(--purple-soft);color:var(--purple);"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg></span><span class="pill p-purple">SECURITY</span></div>
                <strong>XSS Payload Probe</strong><span class="d">Injects &lt;script&gt; inside name</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div class="grid-2">
        <!-- Upgraded Direct Send to RankPulse -->
        <div class="card">
          <div class="card-head">
            <div>
              <h2>Direct Send to RankPulse</h2>
              <p class="sub">Loopback-proxied submission — zero CORS errors, full tags &amp; parsed results.</p>
            </div>
            <span class="pill p-muted" id="rmConnPill"><span class="dot-sm" style="background:var(--sub);"></span>Not connected</span>
          </div>

          <div class="step-block">
            <div class="step-title">
              <span><span class="step-num">1</span>Target API &amp; Exam Cycle</span>
              <button class="btn btn-xs" id="btnLoadCycles">Refresh Cycles</button>
            </div>
            <div class="row" style="margin-bottom:7px;">
              <input type="text" id="rmApiBase" value="http://localhost:3001" style="flex:1;min-width:170px;" placeholder="http://localhost:3001" />
            </div>
            <select id="rmCycleSelect" style="width:100%;">
              <option value="">Connecting to RankPulse API...</option>
            </select>
          </div>

          <div class="step-block">
            <div class="step-title">
              <span><span class="step-num">2</span>Candidate Pair &amp; Tags</span>
              <button class="btn btn-xs" id="btnRmSwapPair">New Pair</button>
            </div>
            <div class="pair-mini-grid" id="rmPairPreview">
              <div class="pair-mini sub">Loading Pair A…</div>
              <div class="pair-mini sub">Loading Pair B…</div>
            </div>
            <div class="row" style="gap:6px;">
              <input type="text" id="rmCustomKey" placeholder="Optional custom enckey..." style="flex:1.4;min-width:140px;" />
              <select id="rmCategory" title="Vertical Category" style="width:76px;">
                <option value="UR">UR</option><option value="OBC">OBC</option><option value="EWS">EWS</option><option value="SC">SC</option><option value="ST">ST</option>
              </select>
              <select id="rmGender" title="Gender" style="width:86px;">
                <option value="MALE">MALE</option><option value="FEMALE">FEMALE</option><option value="NONE">NONE</option>
              </select>
              <select id="rmRegion" title="State / Region Code" style="width:70px;">
                <option value="DL">DL</option><option value="UP">UP</option><option value="MH">MH</option><option value="RJ">RJ</option><option value="BR">BR</option><option value="HR">HR</option><option value="KA">KA</option><option value="WB">WB</option>
              </select>
            </div>
          </div>

          <div class="step-block" style="margin-bottom:0;">
            <div class="step-title">
              <span><span class="step-num">3</span>Send &amp; Inspect Responses</span>
              <button class="btn btn-xs" id="btnClearRmRes">Clear</button>
            </div>
            <div class="row" style="margin-bottom:9px;">
              <button class="btn btn-primary btn-sm" id="btnSendS1">Send Pair A</button>
              <button class="btn btn-primary btn-sm" id="btnSendS2">Send Pair B</button>
              <button class="btn btn-green btn-sm" id="btnSendBoth">Send Both (Quorum=2)</button>
              <button class="btn btn-sm" id="btnSendCustom">Send Custom</button>
            </div>
            <div class="rm-results" id="rmResultList">
              <div class="sub" style="padding:8px 4px;">No submissions sent yet. Pick a cycle above and click Send.</div>
            </div>
          </div>
        </div>

        <!-- Self-Test & Burst Runner -->
        <div class="card">
          <div class="card-head">
            <div>
              <h2>Built-In Self-Test &amp; Burst Runner</h2>
              <p class="sub">Verify deterministic generation, or fire concurrent traffic against this server.</p>
            </div>
          </div>
          <div class="row" style="margin-bottom:11px;">
            <button class="btn btn-primary btn-sm" id="btnSelfTestInline">Run All Self-Tests</button>
            <button class="btn btn-sm" data-burst="10">Burst 10</button>
            <button class="btn btn-sm" data-burst="25">Burst 25</button>
            <button class="btn btn-sm btn-danger" data-burst="50">Burst 50</button>
          </div>
          <div id="burstResultBar" style="margin-bottom:10px;display:none;"></div>
          <div class="log-box" id="selfTestBox" style="max-height:300px;">No self-test run yet. Click "Run All Self-Tests" to verify all 5 deterministic assertions.</div>
        </div>
      </div>
    </section>

    <!-- TAB 2: KEY & QUORUM LAB -->
    <section class="tab-panel" id="panel-keylab">
      <div class="grid-2">
        <div class="card">
          <div class="card-head">
            <div>
              <h2>Answer Key Mode &amp; Custom Overrides</h2>
              <p class="sub">Mutates only official keys / BONUS / DROPPED unless Tamper is enabled.</p>
            </div>
            <span class="pill p-amber" id="keyDirtyPill" style="display:none;">Unsaved mode</span>
          </div>
          <div class="row" style="margin-bottom:10px;">
            <select id="selKeyMode" style="flex:1;">
              <option value="TENTATIVE">TENTATIVE — Original SSC Key</option>
              <option value="FINAL_CLEAN">FINAL_CLEAN — Q3→2, Q28→BONUS, Q55→DROPPED</option>
              <option value="CONFLICT">CONFLICT — Q4 split Opt 1 vs Opt 4</option>
              <option value="MASS_FLIP">MASS_FLIP — Q1–Q25 changed (25%)</option>
              <option value="CUSTOM">CUSTOM — Overrides below</option>
            </select>
            <button class="btn btn-primary btn-sm" id="btnApplyKeyMode">Apply Mode</button>
          </div>
          <div class="row" style="margin-bottom:11px;">
            <button class="btn btn-sm" id="btnQuickClean">+3 Clean Final</button>
            <button class="btn btn-sm" id="btnQuickBonus">+2 Bonus (Q10,Q20)</button>
            <button class="btn btn-sm" id="btnQuickDrop">+2 Dropped (Q15,Q30)</button>
            <button class="btn btn-sm btn-danger" id="btnClearOverrides">Clear All</button>
          </div>
          <div class="row" style="margin-bottom:11px;">
            <input type="number" id="ovQno" min="1" max="100" value="12" style="width:78px;" placeholder="Q.No" />
            <select id="ovTrans">
              <option value="RIGHT">RIGHT</option>
              <option value="BONUS">BONUS</option>
              <option value="DROPPED">DROPPED</option>
            </select>
            <select id="ovOpt">
              <option value="1">Opt 1</option>
              <option value="2">Opt 2</option>
              <option value="3">Opt 3</option>
              <option value="4">Opt 4</option>
            </select>
            <button class="btn btn-sm btn-primary" id="btnAddOverride">+ Set Override</button>
          </div>
          <div id="overridesList" class="sub">No custom overrides active.</div>
        </div>

        <div class="card">
          <div class="card-head">
            <div>
              <h2>Same-Shift Quorum Pair</h2>
              <p class="sub">Guaranteed identical shift + opposite <code>CONFLICT</code> hash parity.</p>
            </div>
            <button class="btn btn-sm" id="btnNewPair">New Pair</button>
          </div>
          <div id="pairBox"></div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h2>Tentative vs Active Key Diff</h2>
            <p class="sub" id="diffSummary">Inspect exact question changes and score delta for any candidate.</p>
          </div>
          <div class="row">
            <input type="text" id="diffEnckey" value="${sampleKey}" style="width:195px;" />
            <button class="btn btn-sm btn-primary" id="btnRefreshDiff">Compare</button>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Q.No</th><th>Part</th><th>Old Key</th><th>New Key</th><th>Chosen</th><th>Status Change</th><th>Transition</th>
              </tr>
            </thead>
            <tbody id="diffBody">
              <tr><td colspan="7" class="empty-state">No changes vs tentative key. Switch Key Mode to see diffs.</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <!-- TAB 3: CHAOS & SECURITY -->
    <section class="tab-panel" id="panel-chaos">
      <div class="grid-2">
        <div class="card">
          <div class="card-head">
            <div>
              <h2>Latency &amp; Fault Sliders</h2>
              <p class="sub">Live edits are protected from polling — adjust freely without snap-back.</p>
            </div>
            <label class="switch" title="When ON, slider changes apply automatically after a 250ms debounce">
              <input type="checkbox" id="chkAutoApply" />
              <span class="switch-track"></span>
              <span>Auto-Apply</span>
            </label>
          </div>

          <div class="dirty-banner" id="chaosDirtyBar">
            <span id="chaosDirtyText">Unsaved changes</span>
            <div class="row">
              <button class="btn btn-xs" id="btnRevertChaos">Revert</button>
              <button class="btn btn-xs btn-primary" id="btnApplyChaosTop">Apply Now</button>
            </div>
          </div>

          <!-- Delay Slider -->
          <div class="slider-card" id="card-delay">
            <div class="slider-head">
              <span class="slider-title">Response Delay <span class="pill p-muted" id="srv-delay">Server: 0ms</span> <span class="pill p-amber" id="delayTimeoutWarn" style="display:none;">Expects FETCH_TIMEOUT at 30s limit</span></span>
              <span class="slider-input-wrap">
                <input type="number" class="slider-num" id="numDelay" min="0" max="60000" step="250" value="0" />
                <span class="sub">ms</span>
              </span>
            </div>
            <input type="range" class="fx-range" id="rngDelay" min="0" max="60000" step="250" value="0" style="--track-col:var(--amber);" />
            <div class="slider-foot">
              <span class="slider-hint">Below Fetch Timeout (default 30s, e.g. 15s–25s) tests slow passing fetches; 30s+ tests <code>FETCH_TIMEOUT</code> unless raised in Admin Settings.</span>
              <div class="chip-row">
                <button type="button" class="q-chip" data-set="delay:0">0</button>
                <button type="button" class="q-chip" data-set="delay:500">500ms</button>
                <button type="button" class="q-chip" data-set="delay:3000">3s</button>
                <button type="button" class="q-chip" data-set="delay:15000">15s</button>
                <button type="button" class="q-chip" data-set="delay:25000">25s</button>
                <button type="button" class="q-chip" data-set="delay:32000">32s</button>
              </div>
            </div>
          </div>

          <!-- 503 Slider -->
          <div class="slider-card" id="card-503">
            <div class="slider-head">
              <span class="slider-title">HTTP 503 Unavailable <span class="pill p-muted" id="srv-503">Server: 0%</span></span>
              <span class="slider-input-wrap">
                <input type="number" class="slider-num" id="num503" min="0" max="100" step="1" value="0" />
                <span class="sub">%</span>
              </span>
            </div>
            <input type="range" class="fx-range" id="rng503" min="0" max="100" step="5" value="0" style="--track-col:var(--red);" />
            <div class="slider-foot">
              <span class="slider-hint">At ~50%+, trips the host circuit breaker and pauses fetches.</span>
              <div class="chip-row">
                <button type="button" class="q-chip" data-set="503:0">0%</button>
                <button type="button" class="q-chip" data-set="503:25">25%</button>
                <button type="button" class="q-chip" data-set="503:50">50%</button>
                <button type="button" class="q-chip" data-set="503:100">100%</button>
              </div>
            </div>
          </div>

          <!-- 429 Slider -->
          <div class="slider-card" id="card-429">
            <div class="slider-head">
              <span class="slider-title">HTTP 429 Rate Limit <span class="pill p-muted" id="srv-429">Server: 0%</span></span>
              <span class="slider-input-wrap">
                <input type="number" class="slider-num" id="num429" min="0" max="100" step="1" value="0" />
                <span class="sub">%</span>
              </span>
            </div>
            <input type="range" class="fx-range" id="rng429" min="0" max="100" step="5" value="0" style="--track-col:var(--red);" />
            <div class="slider-foot">
              <span class="slider-hint">Returns Retry-After: 60 and halves AIMD worker concurrency.</span>
              <div class="chip-row">
                <button type="button" class="q-chip" data-set="429:0">0%</button>
                <button type="button" class="q-chip" data-set="429:25">25%</button>
                <button type="button" class="q-chip" data-set="429:50">50%</button>
                <button type="button" class="q-chip" data-set="429:100">100%</button>
              </div>
            </div>
          </div>

          <!-- Busy Slider -->
          <div class="slider-card" id="card-busy">
            <div class="slider-head">
              <span class="slider-title">Fake 200 "Server Busy" <span class="pill p-muted" id="srv-busy">Server: 0%</span></span>
              <span class="slider-input-wrap">
                <input type="number" class="slider-num" id="numBusy" min="0" max="100" step="1" value="0" />
                <span class="sub">%</span>
              </span>
            </div>
            <input type="range" class="fx-range" id="rngBusy" min="0" max="100" step="5" value="0" style="--track-col:var(--amber);" />
            <div class="slider-foot">
              <span class="slider-hint">Tests completeness gate rejecting disguised busy HTML pages.</span>
              <div class="chip-row">
                <button type="button" class="q-chip" data-set="busy:0">0%</button>
                <button type="button" class="q-chip" data-set="busy:25">25%</button>
                <button type="button" class="q-chip" data-set="busy:50">50%</button>
                <button type="button" class="q-chip" data-set="busy:100">100%</button>
              </div>
            </div>
          </div>

          <!-- Cutoff Slider -->
          <div class="slider-card" id="card-cutoff">
            <div class="slider-head">
              <span class="slider-title">Truncated 200 Cut-Off <span class="pill p-muted" id="srv-cutoff">Server: 0%</span></span>
              <span class="slider-input-wrap">
                <input type="number" class="slider-num" id="numCutoff" min="0" max="100" step="1" value="0" />
                <span class="sub">%</span>
              </span>
            </div>
            <input type="range" class="fx-range" id="rngCutoff" min="0" max="100" step="5" value="0" style="--track-col:var(--amber);" />
            <div class="slider-foot">
              <span class="slider-hint">Sends first 25% of HTML bytes to simulate mid-stream drops.</span>
              <div class="chip-row">
                <button type="button" class="q-chip" data-set="cutoff:0">0%</button>
                <button type="button" class="q-chip" data-set="cutoff:25">25%</button>
                <button type="button" class="q-chip" data-set="cutoff:50">50%</button>
                <button type="button" class="q-chip" data-set="cutoff:100">100%</button>
              </div>
            </div>
          </div>

          <!-- Wrong Board Slider -->
          <div class="slider-card" id="card-wrong">
            <div class="slider-head">
              <span class="slider-title">Wrong / Login Page (200) <span class="pill p-muted" id="srv-wrong">Server: 0%</span></span>
              <span class="slider-input-wrap">
                <input type="number" class="slider-num" id="numWrong" min="0" max="100" step="1" value="0" />
                <span class="sub">%</span>
              </span>
            </div>
            <input type="range" class="fx-range" id="rngWrong" min="0" max="100" step="5" value="0" style="--track-col:var(--purple);" />
            <div class="slider-foot">
              <span class="slider-hint">Returns portal login HTML to exercise failure captures (&gt;2%).</span>
              <div class="chip-row">
                <button type="button" class="q-chip" data-set="wrong:0">0%</button>
                <button type="button" class="q-chip" data-set="wrong:25">25%</button>
                <button type="button" class="q-chip" data-set="wrong:50">50%</button>
                <button type="button" class="q-chip" data-set="wrong:100">100%</button>
              </div>
            </div>
          </div>

          <div class="row" style="justify-content:flex-end;margin-top:12px;">
            <button class="btn btn-danger btn-sm" id="btnZeroChaos">Zero All Faults</button>
            <button class="btn btn-primary btn-sm" id="btnApplyChaos">Apply Controls</button>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <div>
              <h2>Payload Mutations &amp; Security Probes</h2>
              <p class="sub">Toggle adversarial markup or copy probe URLs to verify SSRF &amp; size limits.</p>
            </div>
          </div>
          <div class="toggle-box" id="box-tamper">
            <span><strong>Tamper Q1 Chosen Option</strong><br/><span class="sub">Tests anti-spoofing final-key vote rejection</span></span>
            <label class="switch"><input type="checkbox" id="chkTamper" /><span class="switch-track"></span></label>
          </div>
          <div class="toggle-box" id="box-xss">
            <span><strong>Inject XSS Script in Name</strong><br/><span class="sub">Tests iframe sandbox &amp; HTML sanitizer</span></span>
            <label class="switch"><input type="checkbox" id="chkXss" /><span class="switch-track"></span></label>
          </div>
          <div class="toggle-box" id="box-drop">
            <span><strong>Drop PART-B..D Links</strong><br/><span class="sub">Tests incomplete multi-part detection</span></span>
            <label class="switch"><input type="checkbox" id="chkDropLinks" /><span class="switch-track"></span></label>
          </div>
          <div class="toggle-box" id="box-fail-parts">
            <span><strong>Force HTTP 503 on Parts</strong><br/><span class="sub">Tests progressive partial-section fetching</span></span>
            <div class="row" style="gap:6px;">
              <label class="pill p-muted" style="cursor:pointer;"><input type="checkbox" id="chkFailP1" /> A</label>
              <label class="pill p-muted" style="cursor:pointer;"><input type="checkbox" id="chkFailP2" /> B</label>
              <label class="pill p-muted" style="cursor:pointer;"><input type="checkbox" id="chkFailP3" /> C</label>
              <label class="pill p-muted" style="cursor:pointer;"><input type="checkbox" id="chkFailP4" /> D</label>
            </div>
          </div>

          <h3 style="margin-top:18px;">Adversarial Probe Endpoints</h3>
          <div class="url-row">
            <span>${origin}/__redirect-ssrf <span class="pill p-red">302 → 169.254.169.254</span></span>
            <button class="btn btn-sm" data-copy="${origin}/__redirect-ssrf">Copy</button>
          </div>
          <div class="url-row">
            <span>${origin}/__oversize <span class="pill p-amber">~2.6 MB HTML</span></span>
            <button class="btn btn-sm" data-copy="${origin}/__oversize">Copy</button>
          </div>
          <div class="url-row">
            <span>${origin}/assets/1/..%2F..%2Fsecret.txt <span class="pill p-blue">Path Traversal</span></span>
            <button class="btn btn-sm" data-copy="${origin}/assets/1/..%2F..%2Fsecret.txt">Copy</button>
          </div>
        </div>
      </div>
    </section>

    <!-- TAB 4: CANDIDATE INSPECTOR -->
    <section class="tab-panel" id="panel-candidates">
      <div class="card">
        <div class="card-head">
          <div>
            <h2>Deterministic Candidate Inspector</h2>
            <p class="sub">Explore full profile metadata, Part A–D bars, and click any question to inspect or override.</p>
          </div>
          <div class="row">
            <input type="text" id="txtEnckey" value="${sampleKey}" style="width:200px;" placeholder="Enter enckey..." />
            <button class="btn btn-sm" id="btnLoadCand">Inspect</button>
            <button class="btn btn-sm btn-primary" id="btnRandomCand">Random Student</button>
          </div>
        </div>

        <div id="candHero"></div>

        <div class="between" style="margin-bottom:6px;">
          <h3 style="margin:0;">Interactive 100-Question Answer Map</h3>
          <div class="row" style="gap:5px;">
            <span class="pill p-green">RIGHT</span>
            <span class="pill p-red">WRONG</span>
            <span class="pill" style="background:#64748b;color:#fff;">UNATTEMPTED</span>
            <span class="pill" style="background:#d97706;color:#fff;">BONUS</span>
            <span class="pill" style="background:#475569;color:#fff;">DROPPED</span>
            <span class="pill p-blue">Blue Ring = Changed</span>
          </div>
        </div>
        <div class="grid-4" id="partGrids"></div>

        <div id="qDetailPanel"></div>

        <h3 style="margin-top:16px;">Part A–D Response Sheet Links</h3>
        <div id="candLinks"></div>
      </div>
    </section>

    <!-- TAB 5: DISCOVERY SOURCES LAB -->
    <section class="tab-panel" id="panel-discovery">
      <div class="card">
        <div class="card-head">
          <div>
            <h2>Discovery Sources Test Lab</h2>
            <p class="sub">Runs the real RankPulse parser &amp; classifier against deterministic local fixtures matching production sizes (~248 KB Sarkari HTML, ~144 KB Telegram preview) and anti-bot blocks.</p>
          </div>
          <div class="row" style="gap:8px;">
            <span class="pill p-muted" id="discSummaryPill">Not run yet</span>
            <button class="btn btn-sm btn-primary" id="btnRunAllDiscovery">Run All 3 Tests</button>
          </div>
        </div>

        <div class="grid-3" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px;margin-bottom:14px;">
          <div class="card-tight" style="border:1px solid var(--border);border-radius:12px;padding:14px;background:var(--surface-2);">
            <div class="between" style="margin-bottom:8px;">
              <span class="pill p-blue">sarkari_web</span>
              <select id="discSarkariMode" aria-label="Sarkari mock mode" style="width:auto;padding:4px 8px;font-size:12px;">
                <option value="normal">Normal (~248 KB)</option>
                <option value="blocked">HTTP 403 Blocked</option>
                <option value="ratelimit">HTTP 429 Rate Limit</option>
                <option value="captcha">CAPTCHA Challenge</option>
              </select>
            </div>
            <h3 style="margin:0 0 4px;font-size:14px;">Sarkari Result Web</h3>
            <p class="sub" style="margin:0 0 10px;">42 matching + 6 decoy links → asserts 40-link cap, exactly 5 detail pages, ~1.2s delay between each, and official hosts extracted.</p>
            <div class="row" style="gap:6px;">
              <button class="btn btn-sm btn-primary" id="btnRunSarkariDisc">Run Test</button>
              <a class="btn btn-sm" href="/__discovery/sarkari/answerkey/" target="_blank" rel="noopener">Open Fixture</a>
            </div>
          </div>

          <div class="card-tight" style="border:1px solid var(--border);border-radius:12px;padding:14px;background:var(--surface-2);">
            <div class="between" style="margin-bottom:8px;">
              <span class="pill p-green">telegram_web</span>
              <select id="discTelegramMode" aria-label="Telegram mock mode" style="width:auto;padding:4px 8px;font-size:12px;">
                <option value="normal">Normal (~144 KB)</option>
                <option value="blocked">HTTP 403 Blocked</option>
                <option value="ratelimit">HTTP 429 Rate Limit</option>
                <option value="captcha">CAPTCHA Challenge</option>
              </select>
            </div>
            <h3 style="margin:0 0 4px;font-size:14px;">Public Telegram Channel</h3>
            <p class="sub" style="margin:0 0 10px;">32 matching + 5 decoy posts → asserts 30-post cap, HTML entity decoding (<code>&amp;amp; → &amp;</code>), and official hosts extracted.</p>
            <div class="row" style="gap:6px;">
              <button class="btn btn-sm btn-primary" id="btnRunTelegramDisc">Run Test</button>
              <a class="btn btn-sm" href="/__discovery/telegram/s/SarkariResult2012" target="_blank" rel="noopener">Open Fixture</a>
            </div>
          </div>

          <div class="card-tight" style="border:1px solid var(--border);border-radius:12px;padding:14px;background:var(--surface-2);">
            <div class="between" style="margin-bottom:8px;">
              <span class="pill p-amber">manual_url</span>
              <span class="pill p-muted">6 Cases</span>
            </div>
            <h3 style="margin:0 0 4px;font-size:14px;">Manual Import URL</h3>
            <p class="sub" style="margin:0 0 10px;">Tests official &amp; Sarkari posts, plus HTTP 403 &amp; CAPTCHA blocks both without Title Override (BLOCKED) and with Title Override (OK).</p>
            <div class="row" style="gap:6px;">
              <button class="btn btn-sm btn-primary" id="btnRunManualDisc">Run 6-Case Suite</button>
              <a class="btn btn-sm" href="/__discovery/manual/official-ok" target="_blank" rel="noopener">Open Fixture</a>
            </div>
          </div>
        </div>

        <div class="card-tight" style="border:1px dashed var(--border);border-radius:12px;padding:12px 14px;margin-bottom:14px;">
          <div class="between" style="flex-wrap:wrap;gap:8px;margin-bottom:8px;">
            <strong style="font-size:12.5px;">Interactive Manual Import Sandbox (localhost loopback only)</strong>
            <div class="row" style="gap:5px;flex-wrap:wrap;">
              <button class="btn btn-xs" type="button" data-disc-fill="/__discovery/manual/official-ok|">Official OK</button>
              <button class="btn btn-xs" type="button" data-disc-fill="/__discovery/manual/sarkari-ok|">Sarkari OK</button>
              <button class="btn btn-xs" type="button" data-disc-fill="/__discovery/manual/blocked|">403 (No Override)</button>
              <button class="btn btn-xs" type="button" data-disc-fill="/__discovery/manual/blocked|SSC GD Constable Answer Key 2026">403 + Override</button>
              <button class="btn btn-xs" type="button" data-disc-fill="/__discovery/manual/captcha|RRB ALP CBT-1 Answer Key 2026">CAPTCHA + Override</button>
            </div>
          </div>
          <div class="row" style="gap:8px;flex-wrap:wrap;">
            <input type="text" id="discManualUrl" placeholder="http://localhost:4010/__discovery/manual/blocked" style="flex:2;min-width:240px;" />
            <input type="text" id="discTitleOverride" placeholder="Title Override (optional — rescues blocked portals)" style="flex:1.4;min-width:200px;" />
            <button class="btn btn-sm" id="btnRunCustomManual" type="button">Test Import</button>
          </div>
        </div>

        <div id="discResultsArea">
          <div class="empty-state">Click <strong>Run All 3 Tests</strong> (takes ~5s because Sarkari runs the real 1.2s polite spacing across 5 detail pages) or run any source individually.</div>
        </div>
      </div>
    </section>

    <!-- TAB 6: LIVE TRAFFIC LOG -->
    <section class="tab-panel" id="panel-traffic">
      <div class="card">
        <div class="card-head">
          <div>
            <h2>Live Request Log</h2>
            <p class="sub">Last 100 hits · flicker-free updates · click any row to inspect or open.</p>
          </div>
          <div class="row">
            <label class="switch" title="Hide outcome filter pills with zero hits">
              <input type="checkbox" id="chkHideZero" checked />
              <span class="switch-track"></span>
              <span>Hide 0-count</span>
            </label>
            <input type="text" id="logSearch" placeholder="Search enckey, part, status..." style="width:195px;" />
            <button class="btn btn-sm" id="btnExportLogs">Export JSON</button>
            <button class="btn btn-sm" id="btnExportCsv">Export CSV</button>
          </div>
        </div>

        <div class="telemetry-grid">
          <div class="kpi card-tight" style="margin:0;">
            <div class="kpi-lbl">Logged</div>
            <div class="kpi-val" id="telTotal" style="font-size:18px;">0</div>
          </div>
          <div class="kpi card-tight" style="margin:0;">
            <div class="kpi-lbl">Avg Latency</div>
            <div class="kpi-val" id="telAvg" style="font-size:18px;">0ms</div>
          </div>
          <div class="kpi card-tight" style="margin:0;">
            <div class="kpi-lbl">p95 Latency</div>
            <div class="kpi-val" id="telP95" style="font-size:18px;">0ms</div>
          </div>
          <div class="kpi card-tight" style="margin:0;">
            <div class="kpi-lbl">Fault Rate</div>
            <div class="kpi-val" id="telErr" style="font-size:18px;">0%</div>
          </div>
          <div class="spark-card">
            <div class="between" style="margin-bottom:4px;">
              <span class="kpi-lbl">Latency Sparkline (latest 40)</span>
              <span class="sub mono" id="sparkMax">max 0ms</span>
            </div>
            <svg class="spark-svg" id="sparkSvg" viewBox="0 0 240 34" preserveAspectRatio="none"></svg>
          </div>
        </div>

        <div class="row" id="logFilters" style="margin-bottom:10px;"></div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Time</th><th>Status</th><th>Outcome</th><th>Key Mode</th><th class="mono">enckey</th><th>Part</th><th>Latency</th><th>Actions</th>
              </tr>
            </thead>
            <tbody id="logBody">
              <tr><td colspan="8" class="empty-state">No requests logged yet. Try a Burst run or open a response sheet link.</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <!-- TAB 7: TESTING LAB (SSC CPO 2026 REAL BENCHMARK & CPO 2025 CALIBRATION) -->
    <section class="tab-panel" id="panel-testing">
      <div class="card" style="margin-bottom:14px;">
        <div class="card-head">
          <div>
            <h2>SSC CPO Tier-I 2026 — Real RankMitra Benchmark</h2>
            <p class="sub">Calibrated against real published aggregates from <code>rankmitra.in/ssc/cpo/pre/rank.php</code> (20 Dec 2026, 08:20 PM) inside isolated cycle <code>ssc-cpo-2026-real-bench</code>. Leaves <code>ssc-cpo-tier-1-2026</code> untouched.</p>
          </div>
          <span class="pill p-blue" id="rm26StatusPill">Checking bench...</span>
        </div>

        <div class="grid-2" style="margin-bottom:14px;">
          <div class="card" style="margin:0;padding:14px;background:var(--bg-soft, rgba(148,163,184,0.06));">
            <h3 style="margin-top:0;">Real RankMitra Reference</h3>
            <p class="sub" style="margin-bottom:8px;">49,733 candidates (45,938 with 30+ marks) · 12 shifts · 100 marks (4×25, +1 / −0.25) · Overall Raw Avg: <strong>51.47</strong> · Equal-Topper Law: <strong>89.33</strong></p>
            <div class="table-wrap">
              <table>
                <thead><tr><th>Metric</th><th>Real Value</th></tr></thead>
                <tbody>
                  <tr><td>Anchor Candidate</td><td class="mono">ANKIT SINGH · 226130049110</td></tr>
                  <tr><td>Shift / Category</td><td>25 Nov S2 (55.51 avg) · SC · Male</td></tr>
                  <tr><td>Raw Score</td><td class="mono">60.25 (63R / 11W / 26S · 85% acc)</td></tr>
                  <tr><td>Normalized (Formula-2)</td><td class="mono"><strong>55.68</strong> (−4.57 shift pull)</td></tr>
                  <tr><td>Raw Ranks</td><td class="mono">13,552/49,733 (72.75%ile) · Shift 1,617/3,957</td></tr>
                  <tr><td>Norm Ranks</td><td class="mono">20,572/49,733 (58.64%ile) · Shift 1,617/3,957</td></tr>
                </tbody>
              </table>
            </div>
          </div>

          <div class="card" style="margin:0;padding:14px;background:var(--bg-soft, rgba(148,163,184,0.06));display:flex;flex-direction:column;justify-content:space-between;gap:12px;">
            <div>
              <h3 style="margin-top:0;">Benchmark Controls</h3>
              <p class="sub" id="rm26MetricsLine">Loading benchmark status...</p>
              <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:10px;">
                <label class="sub" for="rm26CohortSize">Cohort:</label>
                <select id="rm26CohortSize" class="select" style="width:auto;">
                  <option value="600">600 candidates</option>
                  <option value="1200" selected>1,200 candidates</option>
                  <option value="2400">2,400 candidates</option>
                  <option value="4800">4,800 candidates</option>
                </select>
                <button class="btn btn-primary" id="btnRm26Seed">Seed CPO 2026 Real Benchmark</button>
                <button class="btn" id="btnRm26Verify">Run RankMitra Parity Check</button>
              </div>
              <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:8px;">
                <button class="btn btn-danger" id="btnRm26Reset">Reset CPO 2026 Bench</button>
                <a class="btn" id="btnRm26OpenAnchor" href="#" target="_blank" rel="noopener noreferrer" style="display:none;">Open ANKIT SINGH (226130049110) Scorecard ↗</a>
              </div>
            </div>
            <div class="sub" style="border-top:1px solid var(--border);padding-top:10px;">
              Note: RankMitra labels 30+ marks as "Serious Candidates Only" (45,938/49,733); production RankPulse snapshots currently use 10% (10+).
            </div>
          </div>
        </div>

        <div class="card" style="margin:0 0 14px 0;padding:14px;">
          <div class="card-head" style="margin-bottom:8px;">
            <h3 style="margin:0;">6-Check RankMitra Parity Verification</h3>
            <span class="pill p-blue" id="rm26VerifyPill">Not run yet</span>
          </div>
          <div id="rm26ChecksBody" class="empty-state">Click <strong>Run RankMitra Parity Check</strong> to compare our SSC June 2025 equipercentile engine against real RankMitra CPO 2026 benchmarks.</div>
        </div>

        <div class="grid-2">
          <div class="card" style="margin:0;padding:14px;">
            <h3 style="margin-top:0;">Anchor Side-by-Side (Ours vs RankMitra Real)</h3>
            <div id="rm26AnchorBody" class="empty-state">Run parity check to compare <code>226130049110</code> normalized score and standings.</div>
          </div>
          <div class="card" style="margin:0;padding:14px;">
            <h3 style="margin-top:0;">12-Shift Comparison (Real vs Lab)</h3>
            <div id="rm26ShiftsBody" class="empty-state">Run parity check to compare all 12 shifts against RankMitra real means and counts.</div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h2>SSC CPO Paper 1 (2025) — Calibration Lab</h2>
            <p class="sub">Real published SSC CPO 2025 parameters &amp; official cutoffs paired with a clearly tagged deterministic synthetic cohort inside an isolated cycle (<code>ssc-cpo-paper-1-2025</code>). Leaves <code>ssc-cpo-tier-1-2026</code> untouched.</p>
          </div>
          <span class="pill p-blue" id="labStatusPill">Checking lab...</span>
        </div>

        <div class="grid-2" style="margin-bottom:14px;">
          <div class="card" style="margin:0;padding:14px;background:var(--bg-soft, rgba(148,163,184,0.06));">
            <h3 style="margin-top:0;">Official Published Parameters</h3>
            <p class="sub" style="margin-bottom:8px;">09–12 Dec 2025 · 12 shifts (3/day) · 200 marks (4×50, +1 / −0.25) · 3,073 vacancies · Result 30 Mar 2026 · 44,067M / 4,320F shortlisted</p>
            <div class="table-wrap">
              <table>
                <thead><tr><th>Category</th><th>Male Cutoff</th><th>Female Cutoff</th></tr></thead>
                <tbody id="labOfficialCutoffsBody">
                  <tr><td>UR</td><td class="mono">119.47517</td><td class="mono">128.01610</td></tr>
                  <tr><td>OBC</td><td class="mono">115.03056</td><td class="mono">124.22057</td></tr>
                  <tr><td>EWS</td><td class="mono">114.60334</td><td class="mono">126.55856</td></tr>
                  <tr><td>SC</td><td class="mono">88.95159</td><td class="mono">100.91972</td></tr>
                  <tr><td>ST</td><td class="mono">89.06346</td><td class="mono">95.19641</td></tr>
                </tbody>
              </table>
            </div>
          </div>

          <div class="card" style="margin:0;padding:14px;background:var(--bg-soft, rgba(148,163,184,0.06));display:flex;flex-direction:column;justify-content:space-between;gap:12px;">
            <div>
              <h3 style="margin-top:0;">Live Lab Controls</h3>
              <p class="sub" id="labMetricsLine">Loading cohort metrics...</p>
              <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:10px;">
                <label class="sub" for="labCohortSize">Cohort:</label>
                <select id="labCohortSize" class="select" style="width:auto;">
                  <option value="360">360 (30 / shift)</option>
                  <option value="480" selected>480 (40 / shift)</option>
                  <option value="960">960 (80 / shift)</option>
                  <option value="1200">1,200 (100 / shift)</option>
                </select>
                <button class="btn btn-primary" id="btnLabSeed">Seed CPO 2025 Cohort</button>
                <button class="btn" id="btnLabVerify">Run 7-Check Verification</button>
              </div>
              <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:8px;">
                <button class="btn" id="btnLabSwitchEq">Use SSC Equipercentile New</button>
                <button class="btn" id="btnLabSwitchOld">Use SSC Old Mean-SD</button>
                <button class="btn btn-danger" id="btnLabReset">Reset Lab Data</button>
              </div>
            </div>
            <div class="row" style="gap:8px;flex-wrap:wrap;border-top:1px solid var(--border);padding-top:10px;">
              <a class="btn" href="/__testing/report?format=json" id="btnLabExportJson">Download JSON Report</a>
              <a class="btn" href="/__testing/report?format=csv" id="btnLabExportCsv">Download CSV Report</a>
              <a class="btn" href="http://localhost:3000/admin/normalization" target="_blank" rel="noopener noreferrer">Open Normalization Studio</a>
            </div>
          </div>
        </div>

        <div id="labChecksArea" class="card" style="margin:0 0 14px 0;padding:14px;">
          <div class="card-head" style="margin-bottom:8px;">
            <h3 style="margin:0;">7-Check Independent Verification Suite</h3>
            <span class="pill p-blue" id="labVerifyPill">Not run yet</span>
          </div>
          <div id="labChecksBody" class="empty-state">Click <strong>Run 7-Check Verification</strong> to independently validate scoring, SSC New Equipercentile parity, variance convergence, ranks/ties, quarantine isolation, subject sums, and wrong-question detection.</div>
        </div>

        <div id="labShiftChartArea" class="card" style="margin:0 0 14px 0;padding:14px;">
          <h3 style="margin-top:0;">12-Shift Difficulty &amp; Normalization Adjustment</h3>
          <div id="labShiftChartBody" class="empty-state">Run verification to render raw vs normalized shift means.</div>
        </div>

        <div class="grid-2">
          <div class="card" style="margin:0;padding:14px;">
            <h3 style="margin-top:0;">Official Cutoff vs Lab Pass Rate</h3>
            <div id="labCutoffBody" class="empty-state">Run verification to compare lab cohorts against official SSC CPO 2025 cutoffs.</div>
          </div>
          <div class="card" style="margin:0;padding:14px;">
            <h3 style="margin-top:0;">Inspect Live Scorecards (:3000)</h3>
            <div id="labSamplesBody" class="empty-state">Seed the cohort to unlock 1-click links to live scorecards (Hardest Shift, Median, Easiest, Tied Pair, Borderline UR Cutoff).</div>
          </div>
        </div>
      </div>
    </section>
  </main>

  <footer class="rp-footer">
    <div class="rp-footer-inner">
      <div class="row" style="gap:10px;">
        <span style="font-weight:800;color:#fff;font-size:13px;">RankPulse<span style="color:#34d399;">.</span></span>
        <span style="color:rgba(203,213,225,.75);">Mock SSC CPO 2026 · Local deterministic developer bench only</span>
      </div>
      <div class="row" style="gap:16px;">
        <a href="http://localhost:3000" target="_blank" rel="noopener noreferrer">RankPulse Home</a>
        <a href="http://localhost:3000/admin/queue" target="_blank" rel="noopener noreferrer">Submission Queue</a>
        <a href="http://localhost:3000/admin/parser" target="_blank" rel="noopener noreferrer">Parser Sandbox</a>
        <a href="http://localhost:3001/health/ready" target="_blank" rel="noopener noreferrer">API Ready</a>
      </div>
    </div>
  </footer>

  <div class="toast" id="toast" role="status" aria-live="polite"></div>

  <script>
    const BASE = "${OFFICIAL_BASE_PATH}";
    const ORIGIN = "${origin}";
    const DEFAULT_KEY = "${sampleKey}";

    let serverState = { chaos: {}, scenario: {}, totalHits: 0 };
    let customOverrides = [];
    let currentPair = [];
    let allLogs = [];
    let lastOutcomeCounts = {};
    let lastLogsSignature = "";
    let logFilter = "ALL";
    let pollPaused = false;
    let chaosDirty = false;
    let keyModeDirty = false;
    let activeDragCount = 0;
    let autoApplyTimer = null;
    let lastCandidateData = null;
    let selectedQuestionNo = null;
    let rmResults = [];
    const prevKpiValues = {};

    const PRESET_NAMES = {
      healthy: "Healthy Tentative Key",
      final_clean: "Final Key (Clean 3 Qs)",
      conflict: "Key Conflict Split",
      mass_flip: "Mass Flip (25% Held)",
      slow: "Slow Load (+3s Delay)",
      outage: "Outage (50% HTTP 503)",
      rate_limit: "Throttle (50% HTTP 429)",
      busy_cutoff: "Fake 200 Busy + Cut-Off",
      wrong_board: "Portal Login HTML",
      tamper: "Tampered Chosen Opt",
      xss: "XSS Payload Probe",
    };

    const SLIDER_META = [
      { key: "delay", rng: "rngDelay", num: "numDelay", card: "card-delay", srv: "srv-delay", max: 60000, unit: "ms", toApi: (v) => v, fromApi: (v) => Math.round(v || 0), field: "delayMs" },
      { key: "503", rng: "rng503", num: "num503", card: "card-503", srv: "srv-503", max: 100, unit: "%", toApi: (v) => v / 100, fromApi: (v) => Math.round((v || 0) * 100), field: "error503Rate" },
      { key: "429", rng: "rng429", num: "num429", card: "card-429", srv: "srv-429", max: 100, unit: "%", toApi: (v) => v / 100, fromApi: (v) => Math.round((v || 0) * 100), field: "error429Rate" },
      { key: "busy", rng: "rngBusy", num: "numBusy", card: "card-busy", srv: "srv-busy", max: 100, unit: "%", toApi: (v) => v / 100, fromApi: (v) => Math.round((v || 0) * 100), field: "busy200Rate" },
      { key: "cutoff", rng: "rngCutoff", num: "numCutoff", card: "card-cutoff", srv: "srv-cutoff", max: 100, unit: "%", toApi: (v) => v / 100, fromApi: (v) => Math.round((v || 0) * 100), field: "cutoff200Rate" },
      { key: "wrong", rng: "rngWrong", num: "numWrong", card: "card-wrong", srv: "srv-wrong", max: 100, unit: "%", toApi: (v) => v / 100, fromApi: (v) => Math.round((v || 0) * 100), field: "wrongBoard200Rate" },
    ];

    const OUTCOME_COLORS = {
      ALL: "var(--blue)", OK: "var(--green)", JSON: "var(--green)",
      "503": "var(--red)", "429": "var(--red)", TAMPER: "var(--red)", SSRF_TRAP: "var(--red)",
      BUSY: "var(--amber)", CUTOFF: "var(--amber)", ABORTED: "var(--amber)", WRONG_BOARD: "var(--purple)", OVERSIZE: "var(--amber)", XSS: "var(--purple)",
    };

    function esc(s) {
      return String(s ?? "").replace(/[&<>"']/g, (ch) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
      }[ch]));
    }

    function toast(msg) {
      const el = document.getElementById("toast");
      el.textContent = msg;
      el.classList.add("show");
      clearTimeout(window.__toastT);
      window.__toastT = setTimeout(() => el.classList.remove("show"), 2300);
    }

    function copyText(txt, label) {
      navigator.clipboard.writeText(txt).then(() => toast(label || "Copied"));
    }

    function setKpi(id, value) {
      const el = document.getElementById(id);
      if (!el) return;
      const next = String(value);
      if (prevKpiValues[id] !== undefined && prevKpiValues[id] !== next) {
        el.classList.remove("kpi-pop");
        void el.offsetWidth;
        el.classList.add("kpi-pop");
      }
      prevKpiValues[id] = next;
      el.textContent = next;
    }

    // Delegated click handlers (zero inline onclick)
    document.addEventListener("click", (e) => {
      const cp = e.target.closest("[data-copy]");
      if (cp) {
        e.stopPropagation();
        copyText(cp.getAttribute("data-copy"), cp.getAttribute("data-copy-msg") || "Copied URL");
        return;
      }
      const burst = e.target.closest("[data-burst]");
      if (burst) {
        runBurst(Number(burst.getAttribute("data-burst")));
        return;
      }
      const dk = e.target.closest("[data-diff-key]");
      if (dk) {
        document.getElementById("diffEnckey").value = dk.getAttribute("data-diff-key");
        refreshDiff();
        return;
      }
      const ik = e.target.closest("[data-inspect-key]");
      if (ik) {
        e.stopPropagation();
        const k = ik.getAttribute("data-inspect-key");
        activateTab("candidates");
        refreshDiff(k);
        return;
      }
      const chip = e.target.closest("[data-set]");
      if (chip) {
        const [k, rawVal] = chip.getAttribute("data-set").split(":");
        const m = SLIDER_META.find((x) => x.key === k);
        if (m) {
          setSliderVisual(m, Number(rawVal));
          markChaosDirty(true);
        }
        return;
      }
      const qcell = e.target.closest("[data-qno]");
      if (qcell) {
        selectedQuestionNo = Number(qcell.getAttribute("data-qno"));
        renderQuestionDetail();
        document.querySelectorAll(".q-cell").forEach((c) => c.classList.toggle("q-selected", Number(c.getAttribute("data-qno")) === selectedQuestionNo));
        return;
      }
      const ovJump = e.target.closest("[data-override-q]");
      if (ovJump) {
        const q = Number(ovJump.getAttribute("data-override-q"));
        activateTab("keylab");
        const input = document.getElementById("ovQno");
        input.value = q;
        input.focus();
        toast("Ready to override Q" + q + " in Key Lab");
        return;
      }
      const row = e.target.closest("tr[data-open-url]");
      if (row) {
        const target = row.getAttribute("data-open-url");
        if (target) window.open(target, "_blank", "noopener,noreferrer");
      }
    });

    // Global drag release guard so pointer exiting slider never locks polling
    const releaseDrag = () => { activeDragCount = 0; };
    window.addEventListener("pointerup", releaseDrag);
    window.addEventListener("pointercancel", releaseDrag);
    window.addEventListener("mouseup", releaseDrag);
    window.addEventListener("touchend", releaseDrag);

    // Persisted Light (default) / Dimmed theme with circular View Transition reveal
    function syncThemeUi(isDimmed) {
      document.getElementById("lblTheme").textContent = isDimmed ? "Light" : "Dimmed";
      document.getElementById("icoTheme").innerHTML = isDimmed
        ? '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>'
        : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>';
    }
    const storedTheme = localStorage.getItem("mock-ssc-theme");
    const initDimmed = storedTheme === "dimmed";
    if (initDimmed) document.body.classList.add("dimmed");
    syncThemeUi(initDimmed);

    document.getElementById("btnTheme").onclick = (ev) => {
      const nextDimmed = !document.body.classList.contains("dimmed");
      const apply = () => {
        document.body.classList.toggle("dimmed", nextDimmed);
        localStorage.setItem("mock-ssc-theme", nextDimmed ? "dimmed" : "light");
        syncThemeUi(nextDimmed);
      };
      const prefersReduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (!document.startViewTransition || prefersReduce) {
        apply();
        return;
      }
      const x = ev.clientX || window.innerWidth - 60;
      const y = ev.clientY || 28;
      const endRadius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
      const transition = document.startViewTransition(apply);
      transition.ready.then(() => {
        document.documentElement.animate(
          { clipPath: ["circle(0px at " + x + "px " + y + "px)", "circle(" + endRadius + "px at " + x + "px " + y + "px)"] },
          { duration: 420, easing: "cubic-bezier(0.22, 1, 0.36, 1)", pseudoElement: "::view-transition-new(root)" },
        );
      });
    };

    // Animated sliding pill tab navigation with URL hash persistence
    function positionTabPill() {
      const bar = document.getElementById("tabBar");
      const active = bar.querySelector(".tab-btn.active");
      const pill = document.getElementById("tabPill");
      if (!active || !pill) return;
      const barRect = bar.getBoundingClientRect();
      const actRect = active.getBoundingClientRect();
      pill.style.width = actRect.width + "px";
      pill.style.transform = "translateX(" + (actRect.left - barRect.left) + "px)";
      pill.style.top = (actRect.top - barRect.top) + "px";
      pill.style.height = actRect.height + "px";
      pill.style.opacity = "1";
    }
    function activateTab(tab) {
      document.querySelectorAll(".tab-btn").forEach((b) => {
        const on = b.dataset.tab === tab;
        b.classList.toggle("active", on);
        b.setAttribute("aria-selected", on ? "true" : "false");
      });
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === "panel-" + tab));
      history.replaceState(null, "", "#" + tab);
      requestAnimationFrame(positionTabPill);
      if (tab === "keylab" && !lastCandidateData) refreshDiff();
    }
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.onclick = () => activateTab(btn.dataset.tab);
    });
    window.addEventListener("resize", () => requestAnimationFrame(positionTabPill));
    const initHash = location.hash.replace("#", "");
    activateTab(["scenarios", "keylab", "chaos", "candidates", "discovery", "traffic"].includes(initHash) ? initHash : "scenarios");
    setTimeout(positionTabPill, 60);

    // Slider visuals + dirty state management
    function setSliderVisual(meta, val) {
      const clamped = Math.max(0, Math.min(meta.max, Number.isFinite(val) ? val : 0));
      const rng = document.getElementById(meta.rng);
      const num = document.getElementById(meta.num);
      rng.value = String(clamped);
      num.value = String(clamped);
      const pct = meta.max > 0 ? Math.min(100, Math.max(0, (clamped / meta.max) * 100)) : 0;
      rng.style.setProperty("--pct", pct + "%");
      const card = document.getElementById(meta.card);
      if (card) {
        card.querySelectorAll(".q-chip").forEach((ch) => {
          ch.classList.toggle("active", ch.getAttribute("data-set") === meta.key + ":" + clamped);
        });
      }
    }

    function countChaosDraftDiffs() {
      const c = serverState.chaos || {};
      const s = serverState.scenario || {};
      let n = 0;
      for (const m of SLIDER_META) {
        const draft = Number(document.getElementById(m.rng).value) || 0;
        const srv = m.fromApi(c[m.field]);
        const dirty = draft !== srv;
        document.getElementById(m.card).classList.toggle("is-dirty", dirty);
        const srvPill = document.getElementById(m.srv);
        srvPill.textContent = dirty ? "Server: " + srv + m.unit + " → Draft: " + draft + m.unit : "Server: " + srv + m.unit;
        srvPill.className = "pill " + (dirty ? "p-amber" : "p-muted");
        if (dirty) n++;
      }
      const toggles = [
        { id: "chkTamper", box: "box-tamper", field: "tamperChosen" },
        { id: "chkXss", box: "box-xss", field: "xssInject" },
        { id: "chkDropLinks", box: "box-drop", field: "dropPartLinks" },
      ];
      for (const t of toggles) {
        const dirty = document.getElementById(t.id).checked !== Boolean(s[t.field]);
        document.getElementById(t.box).classList.toggle("is-dirty", dirty);
        if (dirty) n++;
      }
      const draftFailParts = [1, 2, 3, 4].filter((p) => document.getElementById("chkFailP" + p).checked).join(",");
      const srvFailParts = (s.failParts || []).slice().sort().join(",");
      const fpDirty = draftFailParts !== srvFailParts;
      document.getElementById("box-fail-parts").classList.toggle("is-dirty", fpDirty);
      if (fpDirty) n++;
      return n;
    }

    function updateDirtyUi() {
      const n = countChaosDraftDiffs();
      chaosDirty = n > 0;
      const bar = document.getElementById("chaosDirtyBar");
      bar.classList.toggle("show", chaosDirty);
      document.getElementById("chaosDirtyText").textContent = n + " unsaved change" + (n === 1 ? "" : "s") + " — server keeps previous values until applied";
      document.getElementById("topDirtyPill").style.display = (chaosDirty || keyModeDirty) ? "inline-flex" : "none";
      document.getElementById("keyDirtyPill").style.display = keyModeDirty ? "inline-flex" : "none";
      const dtwLive = document.getElementById("delayTimeoutWarn");
      if (dtwLive) dtwLive.style.display = (Number(document.getElementById("rngDelay").value) || 0) >= 30000 ? "inline-flex" : "none";
    }

    function markChaosDirty(allowAutoApply) {
      updateDirtyUi();
      const autoOn = document.getElementById("chkAutoApply").checked;
      if (allowAutoApply && autoOn && chaosDirty) {
        clearTimeout(autoApplyTimer);
        autoApplyTimer = setTimeout(() => applyChaosControls(true), 250);
      }
    }

    // Bind sliders, numeric inputs, and drag locks
    for (const m of SLIDER_META) {
      const rng = document.getElementById(m.rng);
      const num = document.getElementById(m.num);
      const lockDrag = () => { activeDragCount += 1; };
      rng.addEventListener("pointerdown", lockDrag);
      rng.addEventListener("mousedown", lockDrag);
      rng.addEventListener("touchstart", lockDrag, { passive: true });
      rng.addEventListener("input", () => {
        setSliderVisual(m, Number(rng.value));
        markChaosDirty(true);
      });
      rng.addEventListener("change", () => {
        releaseDrag();
        setSliderVisual(m, Number(rng.value));
        markChaosDirty(true);
      });
      num.addEventListener("input", () => {
        setSliderVisual(m, Number(num.value));
        markChaosDirty(true);
      });
    }
    ["chkTamper", "chkXss", "chkDropLinks", "chkFailP1", "chkFailP2", "chkFailP3", "chkFailP4"].forEach((id) => {
      document.getElementById(id).addEventListener("change", () => markChaosDirty(true));
    });
    document.getElementById("selKeyMode").addEventListener("change", () => {
      keyModeDirty = document.getElementById("selKeyMode").value !== (serverState.scenario?.keyMode || "TENTATIVE");
      updateDirtyUi();
    });

    // Auto-Apply toggle persistence (defaults OFF per plan)
    const chkAuto = document.getElementById("chkAutoApply");
    chkAuto.checked = localStorage.getItem("mock-ssc-auto-apply") === "1";
    chkAuto.addEventListener("change", () => {
      localStorage.setItem("mock-ssc-auto-apply", chkAuto.checked ? "1" : "0");
      toast(chkAuto.checked ? "Auto-Apply enabled (250ms debounce)" : "Auto-Apply paused — use Apply Controls");
      if (chkAuto.checked && chaosDirty) applyChaosControls(true);
    });

    function syncInputsFromServer() {
      const c = serverState.chaos || {};
      const s = serverState.scenario || {};
      for (const m of SLIDER_META) {
        setSliderVisual(m, m.fromApi(c[m.field]));
      }
      document.getElementById("chkTamper").checked = Boolean(s.tamperChosen);
      document.getElementById("chkXss").checked = Boolean(s.xssInject);
      document.getElementById("chkDropLinks").checked = Boolean(s.dropPartLinks);
      const srvFp = s.failParts || [];
      [1, 2, 3, 4].forEach((p) => {
        document.getElementById("chkFailP" + p).checked = srvFp.includes(p);
      });
      chaosDirty = false;
      updateDirtyUi();
    }

    function modePill(mode) {
      if (mode === "TENTATIVE") return "p-green";
      if (mode === "FINAL_CLEAN" || mode === "CUSTOM") return "p-blue";
      if (mode === "CONFLICT") return "p-amber";
      return "p-red";
    }

    async function postControl(payload, msg, opts) {
      const options = opts || {};
      const res = await fetch("/__control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      renderControlState(data, { force: Boolean(options.force) });
      if (msg) toast(msg);
      if (!options.skipDiff) refreshDiff();
      return data;
    }

    function renderControlState(data, opts) {
      const force = Boolean(opts && opts.force);
      serverState = data;
      const c = data.chaos || {};
      const s = data.scenario || {};
      const mode = s.keyMode || "TENTATIVE";
      customOverrides = s.overrides || [];

      setKpi("kpiHits", data.totalHits ?? 0);
      setKpi("kpiMode", mode);
      document.getElementById("kpiOverrides").textContent = customOverrides.length + " custom override(s)";
      const topPill = document.getElementById("topModePill");
      topPill.textContent = mode;
      topPill.className = "pill " + modePill(mode);

      const faults = [];
      if (c.error503Rate > 0) faults.push(Math.round(c.error503Rate * 100) + "% 503");
      if (c.error429Rate > 0) faults.push(Math.round(c.error429Rate * 100) + "% 429");
      if (c.busy200Rate > 0) faults.push(Math.round(c.busy200Rate * 100) + "% Busy");
      if (c.cutoff200Rate > 0) faults.push(Math.round(c.cutoff200Rate * 100) + "% Cut");
      if (c.wrongBoard200Rate > 0) faults.push(Math.round(c.wrongBoard200Rate * 100) + "% Login");
      setKpi("kpiFaults", (c.delayMs || 0) + "ms · " + (faults.length ? faults.join(", ") : "Healthy"));

      const flags = [];
      if (s.tamperChosen) flags.push("Tamper Q1");
      if (s.xssInject) flags.push("XSS Inject");
      if (s.dropPartLinks) flags.push("Drop Links");
      if ((s.failParts || []).length > 0) flags.push("503 P" + s.failParts.join(","));
      document.getElementById("kpiFlags").textContent = flags.length ? flags.join(" · ") : "Clean HTML";

      // Effective State Ribbon in Scenarios tab
      const rk = document.getElementById("ribKey");
      rk.textContent = "Key: " + mode;
      rk.className = "pill " + modePill(mode);
      const rd = document.getElementById("ribDelay");
      rd.textContent = "Delay: " + (c.delayMs || 0) + "ms";
      rd.className = "pill " + ((c.delayMs || 0) >= 30000 ? "p-red" : (c.delayMs || 0) > 0 ? "p-amber" : "p-muted");
      const dtw = document.getElementById("delayTimeoutWarn");
      if (dtw) dtw.style.display = (Number(document.getElementById("rngDelay").value) || 0) >= 30000 ? "inline-flex" : "none";
      const rf = document.getElementById("ribFaults");
      rf.textContent = "Faults: " + (faults.length ? faults.join(", ") : "None");
      rf.className = "pill " + (faults.length ? "p-red" : "p-muted");
      const rfl = document.getElementById("ribFlags");
      rfl.textContent = "HTML: " + (flags.length ? flags.join(", ") : "Clean");
      rfl.className = "pill " + (flags.length ? "p-purple" : "p-muted");

      // Critical bug fix: NEVER clobber user's draft slider/toggle values during live polling
      if (force || (!chaosDirty && activeDragCount === 0)) {
        syncInputsFromServer();
      } else {
        updateDirtyUi();
      }
      if (force || !keyModeDirty) {
        document.getElementById("selKeyMode").value = mode;
        keyModeDirty = false;
      }

      const ovEl = document.getElementById("overridesList");
      if (!customOverrides.length) {
        ovEl.innerHTML = "No custom overrides active.";
      } else {
        ovEl.innerHTML = customOverrides.map((o) =>
          '<span class="chip-x">Q' + esc(o.questionNo) + ": " + (o.transition === "RIGHT" ? "Opt " + esc(o.officialOption) : esc(o.transition)) +
          ' <button type="button" data-rm-ov="' + esc(o.questionNo) + '" aria-label="Remove override">×</button></span>'
        ).join("");
      }

      let inferred = "healthy";
      if (s.tamperChosen) inferred = "tamper";
      else if (s.xssInject) inferred = "xss";
      else if (c.wrongBoard200Rate >= 0.9) inferred = "wrong_board";
      else if (c.busy200Rate > 0 && c.cutoff200Rate > 0) inferred = "busy_cutoff";
      else if (c.error429Rate > 0) inferred = "rate_limit";
      else if (c.error503Rate > 0) inferred = "outage";
      else if (c.delayMs >= 1000) inferred = "slow";
      else if (mode === "FINAL_CLEAN") inferred = "final_clean";
      else if (mode === "CONFLICT") inferred = "conflict";
      else if (mode === "MASS_FLIP") inferred = "mass_flip";
      else if (mode === "CUSTOM") inferred = "custom";
      document.querySelectorAll(".preset").forEach((b) => b.classList.toggle("active", b.dataset.preset === inferred));
      document.getElementById("activePresetLbl").textContent = PRESET_NAMES[inferred] || "Custom Mix";
    }

    function applyChaosControls(silent) {
      clearTimeout(autoApplyTimer);
      return postControl({
        chaos: {
          delayMs: Number(document.getElementById("rngDelay").value),
          error503Rate: Number(document.getElementById("rng503").value) / 100,
          error429Rate: Number(document.getElementById("rng429").value) / 100,
          busy200Rate: Number(document.getElementById("rngBusy").value) / 100,
          cutoff200Rate: Number(document.getElementById("rngCutoff").value) / 100,
          wrongBoard200Rate: Number(document.getElementById("rngWrong").value) / 100,
        },
        scenario: {
          tamperChosen: document.getElementById("chkTamper").checked,
          xssInject: document.getElementById("chkXss").checked,
          dropPartLinks: document.getElementById("chkDropLinks").checked,
          failParts: [1, 2, 3, 4].filter((p) => document.getElementById("chkFailP" + p).checked),
        },
      }, silent ? "Controls auto-applied" : "Chaos controls applied", { force: true, skipDiff: true });
    }

    document.getElementById("btnApplyChaos").onclick = () => applyChaosControls(false);
    document.getElementById("btnApplyChaosTop").onclick = () => applyChaosControls(false);
    document.getElementById("btnRevertChaos").onclick = () => {
      clearTimeout(autoApplyTimer);
      syncInputsFromServer();
      toast("Reverted sliders to active server state");
    };
    document.getElementById("btnZeroChaos").onclick = () => postControl({
      chaos: { delayMs: 0, error503Rate: 0, error429Rate: 0, busy200Rate: 0, cutoff200Rate: 0, wrongBoard200Rate: 0 },
      scenario: { tamperChosen: false, xssInject: false, dropPartLinks: false, failParts: [] },
    }, "All faults cleared", { force: true });

    document.getElementById("overridesList").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-rm-ov]");
      if (!btn) return;
      const q = Number(btn.getAttribute("data-rm-ov"));
      customOverrides = customOverrides.filter((o) => o.questionNo !== q);
      postControl({ scenario: { keyMode: customOverrides.length ? "CUSTOM" : "TENTATIVE", overrides: customOverrides } }, "Removed Q" + q + " override", { force: true });
    });

    document.getElementById("presetGrid").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-preset]");
      if (!btn) return;
      const p = btn.getAttribute("data-preset");
      postControl({ preset: p }, "Switched to " + (PRESET_NAMES[p] || p), { force: true });
    });

    document.getElementById("btnApplyKeyMode").onclick = () => {
      keyModeDirty = false;
      postControl({ scenario: { keyMode: document.getElementById("selKeyMode").value, overrides: customOverrides } }, "Key mode updated", { force: true });
    };
    document.getElementById("btnQuickClean").onclick = () => postControl({ preset: "final_clean" }, "Loaded 3 clean final-key changes", { force: true });
    document.getElementById("btnQuickBonus").onclick = () => {
      customOverrides = [{ questionNo: 10, transition: "BONUS" }, { questionNo: 20, transition: "BONUS" }];
      postControl({ scenario: { keyMode: "CUSTOM", overrides: customOverrides } }, "Marked Q10 & Q20 BONUS", { force: true });
    };
    document.getElementById("btnQuickDrop").onclick = () => {
      customOverrides = [{ questionNo: 15, transition: "DROPPED" }, { questionNo: 30, transition: "DROPPED" }];
      postControl({ scenario: { keyMode: "CUSTOM", overrides: customOverrides } }, "Marked Q15 & Q30 DROPPED", { force: true });
    };
    document.getElementById("btnAddOverride").onclick = () => {
      const q = Number(document.getElementById("ovQno").value);
      const transition = document.getElementById("ovTrans").value;
      const officialOption = Number(document.getElementById("ovOpt").value);
      if (q < 1 || q > 100) return toast("Q.No must be 1–100");
      customOverrides = customOverrides.filter((o) => o.questionNo !== q);
      customOverrides.push({ questionNo: q, transition, ...(transition === "RIGHT" ? { officialOption } : {}) });
      postControl({ scenario: { keyMode: "CUSTOM", overrides: customOverrides } }, "Set Q" + q + " override", { force: true });
    };
    document.getElementById("btnClearOverrides").onclick = () => {
      customOverrides = [];
      postControl({ scenario: { keyMode: "TENTATIVE", overrides: [] } }, "Cleared all overrides", { force: true });
    };

    document.getElementById("btnResetHits").onclick = () => postControl({ resetHits: true }, "Hits & logs cleared", { skipDiff: true });
    document.getElementById("btnResetAll").onclick = () => postControl({ preset: "healthy" }, "Reset to Healthy Tentative", { force: true });
    document.getElementById("btnPausePoll").onclick = () => {
      pollPaused = !pollPaused;
      document.getElementById("btnPausePoll").textContent = pollPaused ? "Resume Live" : "Pause Live";
      document.getElementById("liveDot").classList.toggle("paused", pollPaused);
      toast(pollPaused ? "Live refresh paused" : "Live refresh resumed");
    };

    // RankPulse Integration
    const savedRmApi = localStorage.getItem("mock-ssc-rm-api");
    if (savedRmApi) document.getElementById("rmApiBase").value = savedRmApi;

    async function loadRmCycles(silent) {
      const apiBase = document.getElementById("rmApiBase").value.trim();
      localStorage.setItem("mock-ssc-rm-api", apiBase);
      const pill = document.getElementById("rmConnPill");
      const sel = document.getElementById("rmCycleSelect");
      pill.className = "pill p-amber";
      pill.innerHTML = '<span class="dot-sm" style="background:var(--amber);"></span>Connecting…';
      try {
        const res = await fetch("/__rm-cycles?apiBase=" + encodeURIComponent(apiBase));
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "HTTP " + res.status);
        const list = data.examCycles || [];
        sel.innerHTML = list.length
          ? list.map((c) => '<option value="' + esc(c.id) + '">' + esc(c.name) + " (" + esc(c.examBody) + " · " + esc(c.candidateCount) + " sheets)</option>").join("")
          : '<option value="">No active cycles found</option>';
        pill.className = "pill p-green";
        pill.innerHTML = '<span class="dot-sm" style="background:var(--green);"></span>Connected · ' + list.length + " cycle" + (list.length === 1 ? "" : "s");
        if (!silent) toast("Loaded " + list.length + " exam cycle(s)");
      } catch (err) {
        sel.innerHTML = '<option value="">Could not connect — click Refresh Cycles</option>';
        pill.className = "pill p-red";
        pill.innerHTML = '<span class="dot-sm" style="background:var(--red);"></span>Offline';
        if (!silent) toast("API unreachable: " + (err.message || "check port 3001"));
      }
    }
    document.getElementById("btnLoadCycles").onclick = () => loadRmCycles(false);
    document.getElementById("btnClearRmRes").onclick = () => {
      rmResults = [];
      renderRmResults();
    };

    function renderRmResults() {
      const box = document.getElementById("rmResultList");
      if (!rmResults.length) {
        box.innerHTML = '<div class="sub" style="padding:8px 4px;">No submissions sent yet. Pick a cycle above and click Send.</div>';
        return;
      }
      box.innerHTML = rmResults.map((r) => {
        const ok = r.status >= 200 && r.status < 300;
        const resp = r.response || {};
        const jobTxt = resp.jobId ? "Job " + resp.jobId.slice(0, 8) + "…" : (resp.submissionId ? "Scorecard " + resp.submissionId.slice(0, 8) + "…" : (resp.error || r.error || "Response received"));
        return '<div class="rm-res-card">' +
          '<div class="between">' +
          '<div class="row" style="gap:6px;"><span class="pill ' + (ok ? "p-green" : "p-red") + '">HTTP ' + esc(r.status) + '</span><strong>' + esc(r.label) + '</strong><span class="pill p-muted">' + esc(r.tags.verticalCategory) + " · " + esc(r.tags.gender) + " · " + esc(r.tags.regionCode) + '</span></div>' +
          '<span class="sub mono">' + esc(r.ts) + '</span></div>' +
          '<div class="between" style="margin-top:5px;">' +
          '<span class="sub">' + esc(jobTxt) + ' · <code>' + esc(r.enckey) + '</code></span>' +
          '<button class="btn btn-xs" data-copy="' + esc(r.sheetUrl) + '">Copy URL</button></div>' +
          '<details><summary>Raw JSON</summary><pre>' + esc(JSON.stringify(resp || r.error, null, 2)) + '</pre></details></div>';
      }).join("");
    }

    async function sendStudentToRm(enckey, label) {
      const apiBase = document.getElementById("rmApiBase").value.trim();
      const examCycleId = document.getElementById("rmCycleSelect").value;
      if (!examCycleId) return toast("Load and pick an exam cycle first");
      const tags = {
        verticalCategory: document.getElementById("rmCategory").value,
        gender: document.getElementById("rmGender").value,
        regionCode: document.getElementById("rmRegion").value,
      };
      const res = await fetch("/__send-to-rankmitra", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiBase, examCycleId, enckey, ...tags }),
      });
      const data = await res.json();
      rmResults.unshift({
        label, enckey, status: data.status, sheetUrl: data.sheetUrl || "",
        tags: data.tags || tags, response: data.response, error: data.error,
        ts: new Date().toLocaleTimeString(),
      });
      if (rmResults.length > 8) rmResults.length = 8;
      renderRmResults();
      toast(label + " → HTTP " + data.status);
    }
    document.getElementById("btnSendS1").onclick = () => currentPair[0] && sendStudentToRm(currentPair[0].enckey, "Pair A");
    document.getElementById("btnSendS2").onclick = () => currentPair[1] && sendStudentToRm(currentPair[1].enckey, "Pair B");
    document.getElementById("btnSendBoth").onclick = async () => {
      if (!currentPair[0] || !currentPair[1]) return;
      await sendStudentToRm(currentPair[0].enckey, "Pair A");
      await sendStudentToRm(currentPair[1].enckey, "Pair B");
    };
    document.getElementById("btnSendCustom").onclick = () => {
      const k = document.getElementById("rmCustomKey").value.trim();
      if (!k) return toast("Enter a custom enckey first");
      sendStudentToRm(k, "Custom");
    };

    // Burst & Self-Test
    async function runBurst(count) {
      const bar = document.getElementById("burstResultBar");
      bar.style.display = "block";
      bar.innerHTML = '<span class="pill p-amber">Firing ' + count + ' concurrent requests…</span>';
      const res = await fetch("/__burst", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ count }),
      });
      const data = await res.json();
      const statusPills = Object.entries(data.statuses || {}).map(([code, cnt]) => {
        const cls = code === "200" ? "p-green" : "p-red";
        return '<span class="pill ' + cls + '">HTTP ' + esc(code) + ": " + esc(cnt) + "</span>";
      }).join(" ");
      bar.innerHTML = '<div class="row"><span class="pill p-blue">' + esc(data.count) + " reqs · " + esc(data.durationMs) + "ms</span> " + statusPills + "</div>";
      toast("Burst done: " + data.count + " reqs");
      refreshStatusAndLogs();
    }

    async function runSelfTests() {
      activateTab("scenarios");
      const box = document.getElementById("selfTestBox");
      box.textContent = "Running self-tests…";
      const res = await fetch("/__self-test");
      const data = await res.json();
      box.innerHTML = data.checks.map((ck) =>
        '<div style="padding:6px 0;border-bottom:1px solid var(--border);"><span class="pill ' + (ck.pass ? "p-green" : "p-red") + '">' + (ck.pass ? "PASS" : "FAIL") + "</span> <strong>" + esc(ck.name) + '</strong><br/><span class="sub mono">' + esc(ck.detail) + "</span></div>"
      ).join("");
      toast("Self-tests completed");
    }
    document.getElementById("btnRunChecks").onclick = runSelfTests;
    document.getElementById("btnSelfTestInline").onclick = runSelfTests;

    // Pair generator (updates both Key Lab & Scenarios Direct Send preview)
    async function loadPair(seed) {
      const res = await fetch("/__sample-pair?seed=" + encodeURIComponent(seed || ("p" + Date.now().toString(36))));
      const data = await res.json();
      currentPair = data.pair || [];
      document.getElementById("rmPairPreview").innerHTML = currentPair.map((p, idx) =>
        '<div class="pair-mini"><strong>Pair ' + (idx === 0 ? "A" : "B") + "</strong> · " + esc(p.candidateName) +
        '<br/><span class="sub mono">' + esc(p.rollNumber) + " · " + esc(p.enckey.slice(0, 10)) + '…</span>' +
        '<br/><span class="sub">' + esc(p.testDate) + " · " + esc(p.testTimeAndShift) + "</span></div>"
      ).join("");
      document.getElementById("pairBox").innerHTML = currentPair.map((p, idx) => {
        const u = ORIGIN + BASE + "/ViewCandResponse.aspx?enckey=" + encodeURIComponent(p.enckey);
        return '<div class="url-row"><span><strong>S' + (idx + 1) + ":</strong> " + esc(p.candidateName) + " · <code>" + esc(p.rollNumber) + "</code><br/><span class='sub'>" + esc(p.testDate) + " · " + esc(p.testTimeAndShift) + '</span><br/><a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + esc(u) + '</a></span><div class="row"><button class="btn btn-sm" data-copy="' + esc(u) + '">Copy</button><button class="btn btn-sm" data-diff-key="' + esc(p.enckey) + '">Diff</button><button class="btn btn-sm" data-inspect-key="' + esc(p.enckey) + '">Inspect</button></div></div>';
      }).join("");
    }
    document.getElementById("btnNewPair").onclick = () => loadPair();
    document.getElementById("btnRmSwapPair").onclick = () => loadPair();

    // Candidate Inspector + Interactive Question Detail + Key Diff
    async function refreshDiff(overrideKey) {
      const key = (overrideKey || document.getElementById("diffEnckey").value || DEFAULT_KEY).trim();
      document.getElementById("diffEnckey").value = key;
      const res = await fetch("/__key-diff?enckey=" + encodeURIComponent(key));
      const d = await res.json();
      lastCandidateData = d;
      const deltaNum = Number(d.scoreDelta) || 0;
      document.getElementById("diffSummary").innerHTML =
        "<strong>" + esc(d.profile.candidateName) + "</strong> · Tentative <code>" + esc(d.tentativeScore) + "</code> → Active <code>" + esc(d.currentScore) + "</code> " +
        '<span class="pill ' + (deltaNum > 0 ? "p-green" : deltaNum < 0 ? "p-red" : "p-blue") + '">' +
        esc(deltaNum > 0 ? "+" + d.scoreDelta : d.scoreDelta) + " marks</span> · " + d.diffs.length + " question(s) changed";

      const tbody = document.getElementById("diffBody");
      if (!d.diffs.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty-state">No changes vs tentative key. Switch Key Mode to FINAL_CLEAN, CONFLICT, MASS_FLIP, or CUSTOM.</td></tr>';
      } else {
        tbody.innerHTML = d.diffs.map((x) =>
          "<tr><td class='mono'><strong>Q" + esc(x.questionNo) + "</strong></td><td>" + esc(x.partLabel) + "</td><td class='mono'>Opt " + esc(x.oldOfficial) + "</td><td class='mono'>Opt " + esc(x.newOfficial) + "</td><td class='mono'>" + (x.chosenOption ? "Opt " + esc(x.chosenOption) : "—") + "</td><td>" + esc(x.oldStatus) + " → <strong>" + esc(x.newStatus) + '</strong></td><td><span class="pill ' + (x.tampered ? "p-red" : x.transition === "BONUS" ? "p-amber" : x.transition === "DROPPED" ? "p-purple" : "p-blue") + '">' + (x.tampered ? "TAMPERED" : esc(x.transition)) + "</span></td></tr>"
        ).join("");
      }
      renderCandidateInspector(d);
    }
    document.getElementById("btnRefreshDiff").onclick = () => refreshDiff();
    document.getElementById("diffEnckey").addEventListener("keydown", (e) => {
      if (e.key === "Enter") refreshDiff();
    });

    function initials(name) {
      return String(name || "?").trim().split(/\\s+/).slice(0, 2).map((w) => w[0] || "").join("").toUpperCase();
    }

    function renderQuestionDetail() {
      const box = document.getElementById("qDetailPanel");
      if (!lastCandidateData || !selectedQuestionNo) {
        box.innerHTML = "";
        return;
      }
      let found = null;
      let partLabel = "";
      for (const ps of lastCandidateData.partSummaries || []) {
        const hit = ps.questions.find((q) => q.questionNo === selectedQuestionNo);
        if (hit) { found = hit; partLabel = ps.label + " · " + ps.subjectName; break; }
      }
      if (!found) { box.innerHTML = ""; return; }
      const stCls = found.status === "RIGHT" ? "p-green" : found.status === "WRONG" ? "p-red" : found.status === "BONUS" ? "p-amber" : "p-muted";
      const tent = found.tentativeOfficialOption ?? found.officialOption;
      box.innerHTML = '<div class="q-detail">' +
        '<div class="row" style="gap:10px;">' +
        '<strong class="mono" style="font-size:15px;">Q' + esc(found.questionNo) + '</strong>' +
        '<span class="pill ' + stCls + '">' + esc(found.status) + '</span>' +
        '<span class="sub">' + esc(partLabel) + '</span>' +
        '<span class="pill p-muted">Tentative: Opt ' + esc(tent) + '</span>' +
        '<span class="pill p-blue">Active: Opt ' + esc(found.officialOption) + '</span>' +
        '<span class="pill p-muted">Chosen: ' + (found.chosenOption ? "Opt " + esc(found.chosenOption) : "Unattempted") + '</span>' +
        (found.changed ? '<span class="pill p-amber">' + esc(found.transition || "CHANGED") + '</span>' : '') +
        '</div>' +
        '<button class="btn btn-sm btn-primary" data-override-q="' + esc(found.questionNo) + '">Override Q' + esc(found.questionNo) + ' in Key Lab →</button>' +
        '</div>';
    }

    function renderCandidateInspector(d) {
      const key = d.enckey;
      document.getElementById("txtEnckey").value = key;
      const p = d.profile;
      const ov = d.overall || { right: 0, wrong: 0, unattempted: 0, bonus: 0, dropped: 0, totalQuestions: 100, accuracyPct: 0 };
      const deltaNum = Number(d.scoreDelta) || 0;

      document.getElementById("candHero").innerHTML =
        '<div class="cand-hero">' +
        '<div class="cand-id">' +
        '<div class="avatar">' + esc(initials(p.candidateName)) + '</div>' +
        '<div>' +
        '<div class="row" style="gap:7px;"><strong style="font-size:15px;">' + esc(p.candidateName) + '</strong><button class="btn btn-xs" data-copy="' + esc(p.rollNumber) + '" data-copy-msg="Copied Roll No.">Roll: ' + esc(p.rollNumber) + '</button></div>' +
        '<div class="sub" style="margin-top:3px;">' + esc(p.testDate) + " · " + esc(p.testTimeAndShift) + '</div>' +
        '<div class="sub">' + esc(p.centreName || "SSC Exam Centre") + '</div>' +
        '</div></div>' +
        '<div class="cand-kpis">' +
        '<div class="cand-stat"><div class="l">Score</div><div class="v">' + esc(d.currentScore) + '</div><div class="sub mono">' + (deltaNum === 0 ? "tentative" : (deltaNum > 0 ? "+" : "") + esc(d.scoreDelta)) + '</div></div>' +
        '<div class="cand-stat"><div class="l">Accuracy</div><div class="v" style="color:var(--green);">' + esc(ov.accuracyPct) + '%</div><div class="sub">' + esc(ov.right) + "R / " + esc(ov.wrong) + 'W</div></div>' +
        '<div class="cand-stat"><div class="l">Skipped</div><div class="v" style="color:var(--sub);">' + esc(ov.unattempted) + '</div><div class="sub">' + (ov.bonus ? esc(ov.bonus) + "B " : "") + (ov.dropped ? esc(ov.dropped) + "D" : "of " + esc(ov.totalQuestions)) + '</div></div>' +
        '</div></div>';

      document.getElementById("partGrids").innerHTML = (d.partSummaries || []).map((ps) => {
        const tot = ps.questions.length || 25;
        const bar = '<div class="part-bar">' +
          '<div style="width:' + ((ps.right / tot) * 100) + '%;background:var(--green);"></div>' +
          '<div style="width:' + ((ps.wrong / tot) * 100) + '%;background:var(--red);"></div>' +
          '<div style="width:' + ((ps.bonus / tot) * 100) + '%;background:#d97706;"></div>' +
          '<div style="width:' + ((ps.unattempted / tot) * 100) + '%;background:#64748b;"></div>' +
          '</div>';
        const dots = ps.questions.map((q) =>
          '<button type="button" data-qno="' + esc(q.questionNo) + '" class="q-cell q-' + esc(q.status) + (q.changed ? " q-changed" : "") + (selectedQuestionNo === q.questionNo ? " q-selected" : "") + '" title="Q' + esc(q.questionNo) + ": " + esc(q.status) + " (Key Opt " + esc(q.officialOption) + ", Chosen " + (q.chosenOption || "—") + ')">' + esc(q.questionNo) + "</button>"
        ).join("");
        return '<div class="kpi"><strong>' + esc(ps.label) + '</strong> <span class="pill p-blue mono" style="float:right;">' + esc(ps.rawScore) + '</span>' +
          '<div class="sub" style="margin-top:2px;">' + esc(ps.subjectName) + '</div>' + bar +
          '<div class="sub">' + esc(ps.right) + "R · " + esc(ps.wrong) + "W · " + esc(ps.unattempted) + "U" + (ps.bonus ? " · " + esc(ps.bonus) + "B" : "") + (ps.dropped ? " · " + esc(ps.dropped) + "D" : "") + '</div>' +
          '<div class="q-grid" style="margin-top:8px;">' + dots + "</div></div>";
      }).join("");

      if (selectedQuestionNo) renderQuestionDetail();

      const files = ["ViewCandResponse.aspx", "ViewCandResponse2.aspx", "ViewCandResponse3.aspx", "ViewCandResponse4.aspx"];
      const labels = ["PART-A · Reasoning", "PART-B · GK", "PART-C · Quant", "PART-D · English"];
      document.getElementById("candLinks").innerHTML = files.map((f, i) => {
        const u = ORIGIN + BASE + "/" + f + "?enckey=" + encodeURIComponent(key);
        return '<div class="url-row"><span><strong>' + labels[i] + ':</strong> <a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + esc(u) + '</a></span><div class="row"><a class="btn btn-xs" href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">Open</a><button class="btn btn-xs" data-copy="' + esc(u) + '">Copy</button><a class="btn btn-xs" href="' + esc(u) + '&download=1">Download .html</a><a class="btn btn-xs" href="' + esc(u) + '&format=json" target="_blank" rel="noopener noreferrer">JSON</a></div></div>';
      }).join("");
    }

    document.getElementById("btnLoadCand").onclick = () => refreshDiff(document.getElementById("txtEnckey").value);
    document.getElementById("txtEnckey").addEventListener("keydown", (e) => {
      if (e.key === "Enter") refreshDiff(document.getElementById("txtEnckey").value);
    });
    document.getElementById("btnRandomCand").onclick = () => {
      selectedQuestionNo = null;
      refreshDiff("rnd_" + Math.random().toString(36).slice(2, 12));
    };

    // Traffic Telemetry, Sparkline, Flicker-Free Table & CSV Export
    function renderSparkline(logs) {
      const svg = document.getElementById("sparkSvg");
      const sample = logs.slice(0, 40).reverse();
      if (!sample.length) {
        svg.innerHTML = "";
        document.getElementById("sparkMax").textContent = "max 0ms";
        return;
      }
      const maxLat = Math.max(10, ...sample.map((l) => l.latencyMs || 0));
      document.getElementById("sparkMax").textContent = "max " + maxLat + "ms";
      const gap = 240 / Math.max(1, sample.length);
      const bw = Math.max(2, gap - 1.5);
      svg.innerHTML = sample.map((l, i) => {
        const h = Math.max(3, Math.round(((l.latencyMs || 0) / maxLat) * 30));
        const col = OUTCOME_COLORS[l.outcome] || "var(--blue)";
        return '<rect x="' + (i * gap).toFixed(1) + '" y="' + (34 - h) + '" width="' + bw.toFixed(1) + '" height="' + h + '" rx="1.2" fill="' + col + '"><title>' + esc(l.outcome + " · " + l.latencyMs + "ms") + "</title></rect>";
      }).join("");
    }

    function renderLogs(outcomeCounts) {
      lastOutcomeCounts = outcomeCounts || {};
      const counts = lastOutcomeCounts;
      const total = allLogs.length;
      const okCount = (counts.OK || 0) + (counts.JSON || 0);
      setKpi("kpiOkPct", total ? Math.round((okCount / total) * 100) + "% OK" : "100%");
      document.getElementById("tabLogCount").textContent = total;

      const bar = document.getElementById("distBar");
      if (!total) {
        bar.innerHTML = "";
      } else {
        const seg = (n, col) => n ? '<div class="dist-seg" style="width:' + ((n / total) * 100) + "%;background:" + col + ';"></div>' : "";
        bar.innerHTML = seg(okCount, "var(--green)") + seg((counts["503"] || 0) + (counts["429"] || 0), "var(--red)") + seg((counts.BUSY || 0) + (counts.CUTOFF || 0) + (counts.WRONG_BOARD || 0), "var(--amber)");
      }

      // Telemetry strip
      setKpi("telTotal", total);
      if (!total) {
        setKpi("telAvg", "0ms");
        setKpi("telP95", "0ms");
        setKpi("telErr", "0%");
      } else {
        const lats = allLogs.map((l) => l.latencyMs || 0).sort((a, b) => a - b);
        const avg = Math.round(lats.reduce((a, b) => a + b, 0) / lats.length);
        const p95 = lats[Math.min(lats.length - 1, Math.floor(lats.length * 0.95))] || 0;
        const errPct = Math.round(((total - okCount) / total) * 100);
        setKpi("telAvg", avg + "ms");
        setKpi("telP95", p95 + "ms");
        setKpi("telErr", errPct + "%");
      }

      const hideZero = document.getElementById("chkHideZero").checked;
      const q = document.getElementById("logSearch").value.trim().toLowerCase();
      const sig = [total, allLogs[0]?.ts || "", logFilter, q, hideZero ? 1 : 0].join("|");
      if (sig === lastLogsSignature) return;
      lastLogsSignature = sig;

      renderSparkline(allLogs);

      const keys = ["ALL", "OK", "JSON", "503", "429", "BUSY", "CUTOFF", "WRONG_BOARD", "TAMPER", "XSS", "SSRF_TRAP", "OVERSIZE"];
      document.getElementById("logFilters").innerHTML = keys
        .filter((k) => k === "ALL" || k === logFilter || !hideZero || (counts[k] || 0) > 0)
        .map((k) => {
          const c = k === "ALL" ? total : (counts[k] || 0);
          return '<button type="button" class="filter-pill' + (logFilter === k ? " active" : "") + '" data-lf="' + k + '"><span class="dot-sm" style="background:' + (OUTCOME_COLORS[k] || "var(--blue)") + ';"></span>' + k + " (" + c + ")</button>";
        }).join("");

      const rows = allLogs.filter((l) => {
        if (logFilter !== "ALL" && l.outcome !== logFilter) return false;
        if (q) {
          const hay = [l.enckey, l.status, l.outcome, l.keyMode, l.part ? "PART-" + ["A","B","C","D"][l.part - 1] : ""].join(" ").toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      const tbody = document.getElementById("logBody");
      if (!rows.length) {
        tbody.innerHTML = '<tr><td colspan="8" class="empty-state">No matching requests. Adjust search/filters or fire a burst from Scenarios.</td></tr>';
        return;
      }
      const maxLat = Math.max(10, ...rows.map((r) => r.latencyMs || 0));
      tbody.innerHTML = rows.map((l) => {
        const oc = l.outcome === "OK" || l.outcome === "JSON" ? "p-green" : (l.outcome === "503" || l.outcome === "429" || l.outcome === "TAMPER" || l.outcome === "SSRF_TRAP" ? "p-red" : "p-amber");
        const lCol = OUTCOME_COLORS[l.outcome] || "var(--blue)";
        const lPct = Math.max(4, Math.round(((l.latencyMs || 0) / maxLat) * 100));
        const safeUrl = esc(l.url || ORIGIN);
        return '<tr class="clickable" data-open-url="' + safeUrl + '">' +
          '<td class="mono sub">' + esc(new Date(l.ts).toLocaleTimeString()) + '</td>' +
          '<td><span class="pill ' + (l.status === 200 ? "p-green" : "p-red") + '">' + esc(l.status) + '</span></td>' +
          '<td><span class="pill ' + oc + '">' + esc(l.outcome) + '</span></td>' +
          '<td>' + esc(l.keyMode) + '</td>' +
          '<td class="mono">' + esc(l.enckey || "—") + '</td>' +
          '<td>' + (l.part ? "PART-" + ["A","B","C","D"][l.part - 1] : "—") + '</td>' +
          '<td><span class="lat-wrap mono"><span class="lat-bar"><span class="lat-fill" style="width:' + lPct + "%;background:" + lCol + ';"></span></span>' + esc(l.latencyMs) + 'ms</span></td>' +
          '<td><div class="row" style="gap:4px;flex-wrap:nowrap;">' +
          (l.enckey ? '<button class="btn btn-xs" data-inspect-key="' + esc(l.enckey) + '">Inspect</button>' : '') +
          '<button class="btn btn-xs" data-copy="' + safeUrl + '">Copy</button></div></td></tr>';
      }).join("");
    }

    document.getElementById("logFilters").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-lf]");
      if (!btn) return;
      logFilter = btn.getAttribute("data-lf");
      lastLogsSignature = "";
      renderLogs(lastOutcomeCounts);
    });
    document.getElementById("logSearch").addEventListener("input", () => { lastLogsSignature = ""; renderLogs(lastOutcomeCounts); });
    document.getElementById("chkHideZero").addEventListener("change", () => { lastLogsSignature = ""; renderLogs(lastOutcomeCounts); });

    document.getElementById("btnExportLogs").onclick = () => {
      const blob = new Blob([JSON.stringify(allLogs, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "mock-ssc-traffic-logs.json";
      a.click();
      URL.revokeObjectURL(a.href);
    };
    document.getElementById("btnExportCsv").onclick = () => {
      const csvCell = (v) => {
        const s = String(v ?? "");
        return /[",\\n\\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      };
      const header = ["ts", "status", "outcome", "keyMode", "enckey", "part", "latencyMs", "url"].join(",");
      const lines = allLogs.map((l) => [l.ts, l.status, l.outcome, l.keyMode, l.enckey, l.part ?? "", l.latencyMs, l.url].map(csvCell).join(","));
      const blob = new Blob([[header, ...lines].join("\\r\\n")], { type: "text/csv;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "mock-ssc-traffic-logs.csv";
      a.click();
      URL.revokeObjectURL(a.href);
    };

    async function refreshStatusAndLogs() {
      if (pollPaused) return;
      try {
        const [ctrlRes, logsRes, healthRes] = await Promise.all([
          fetch("/__control"),
          fetch("/__logs"),
          fetch("/health"),
        ]);
        const ctrl = await ctrlRes.json();
        const logs = await logsRes.json();
        const health = await healthRes.json();
        renderControlState(ctrl, { force: false });
        const tpl = document.getElementById("topTplPill");
        tpl.textContent = health.templatesLoaded + "/4 templates";
        tpl.className = "pill " + (health.templatesLoaded === 4 ? "p-blue" : "p-amber");
        allLogs = logs.logs || [];
        renderLogs(logs.outcomeCounts || {});
      } catch {}
    }

    // Discovery Sources Lab runner
    function renderDiscoverySuites(data) {
      const area = document.getElementById("discResultsArea");
      const pill = document.getElementById("discSummaryPill");
      if (!data || !Array.isArray(data.suites)) {
        area.innerHTML = '<div class="empty-state">No results returned.</div>';
        return;
      }
      const passed = data.suites.filter((s) => s.status === "PASS").length;
      pill.textContent = passed + "/" + data.suites.length + " Suites Passed";
      pill.className = "pill " + (data.allPass ? "p-green" : "p-red");

      area.innerHTML = data.suites.map((suite) => {
        const badge = suite.status === "PASS" ? "p-green" : "p-red";
        const sizeLabel = suite.payloadBytes ? " · " + (suite.payloadBytes / 1024).toFixed(1) + " KB" : "";
        const checksHtml = suite.checks.map((c) => {
          const cp = c.pass ? "p-green" : "p-red";
          return '<tr>' +
            '<td style="width:74px;"><span class="pill ' + cp + '">' + (c.pass ? "PASS" : "FAIL") + '</span></td>' +
            '<td style="font-weight:600;">' + esc(c.name) + '</td>' +
            '<td class="mono sub">' + esc(c.detail) + '</td>' +
          '</tr>';
        }).join("");
        const samplesHtml = suite.samples && suite.samples.length ? (
          '<div style="margin-top:10px;">' +
            '<div class="kpi-lbl" style="margin-bottom:6px;">Sample Extracted &amp; Classified Items (' + suite.samples.length + ')</div>' +
            '<div class="table-wrap"><table><thead><tr><th>Decoded Title</th><th>Board</th><th>Parser</th><th>Official Hosts</th></tr></thead><tbody>' +
            suite.samples.map((s) =>
              '<tr>' +
                '<td><strong>' + esc(s.cleanName) + '</strong><div class="sub mono" style="font-size:11px;">' + esc(s.rawTitle) + '</div></td>' +
                '<td><span class="pill p-muted">' + esc(s.board) + '</span></td>' +
                '<td class="mono">' + esc(s.parser || "—") + '</td>' +
                '<td class="mono sub">' + esc((s.hosts || []).join(", ") || "none") + '</td>' +
              '</tr>'
            ).join("") +
            '</tbody></table></div>' +
          '</div>'
        ) : "";
        return '<div class="card-tight" style="border:1px solid var(--border);border-radius:12px;padding:14px;margin-bottom:12px;background:var(--surface);">' +
          '<div class="between" style="margin-bottom:8px;">' +
            '<div class="row" style="gap:8px;"><span class="pill ' + badge + '">' + esc(suite.status) + '</span><strong style="font-size:13.5px;">' + esc(suite.title) + '</strong></div>' +
            '<span class="sub mono">' + esc(suite.durationMs) + 'ms' + esc(sizeLabel) + '</span>' +
          '</div>' +
          '<div class="table-wrap"><table><tbody>' + checksHtml + '</tbody></table></div>' +
          samplesHtml +
        '</div>';
      }).join("");
    }

    async function runDiscoveryTest(payload, label) {
      const area = document.getElementById("discResultsArea");
      const pill = document.getElementById("discSummaryPill");
      pill.textContent = "Running " + label + "...";
      pill.className = "pill p-blue";
      area.innerHTML = '<div class="empty-state">Running <strong>' + esc(label) + '</strong> against local fixtures... ' + (payload.target === "all" || payload.target === "sarkari_web" ? "(includes ~4.8s real 1.2s polite spacing)" : "") + '</div>';
      try {
        const res = await fetch("/__discovery/run-tests", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          pill.textContent = "Error";
          pill.className = "pill p-red";
          area.innerHTML = '<div class="empty-state">' + esc(data.error || "Test request failed") + '</div>';
          return;
        }
        renderDiscoverySuites(data);
      } catch (err) {
        pill.textContent = "Error";
        pill.className = "pill p-red";
        area.innerHTML = '<div class="empty-state">' + esc(err && err.message ? err.message : "Network error") + '</div>';
      }
    }

    document.getElementById("btnRunAllDiscovery").onclick = () => runDiscoveryTest({ target: "all", mode: "normal" }, "All 3 Discovery Tests");
    document.getElementById("btnRunSarkariDisc").onclick = () => runDiscoveryTest({ target: "sarkari_web", mode: document.getElementById("discSarkariMode").value }, "Sarkari Result Web");
    document.getElementById("btnRunTelegramDisc").onclick = () => runDiscoveryTest({ target: "telegram_web", mode: document.getElementById("discTelegramMode").value }, "Public Telegram Channel");
    document.getElementById("btnRunManualDisc").onclick = () => runDiscoveryTest({ target: "manual_import" }, "Manual Import URL (6 Cases)");
    document.getElementById("btnRunCustomManual").onclick = () => {
      const manualUrl = document.getElementById("discManualUrl").value.trim();
      const titleOverride = document.getElementById("discTitleOverride").value.trim();
      if (!manualUrl) {
        toast("Enter a localhost mock URL or pick a quick-fill button.");
        return;
      }
      runDiscoveryTest({ target: "manual_import", manualUrl, titleOverride }, "Custom Manual Import");
    };
    document.querySelectorAll("[data-disc-fill]").forEach((btn) => {
      btn.onclick = () => {
        const parts = (btn.getAttribute("data-disc-fill") || "").split("|");
        document.getElementById("discManualUrl").value = ORIGIN + (parts[0] || "");
        document.getElementById("discTitleOverride").value = parts[1] || "";
      };
    });

    // --- Testing Lab (SSC CPO 2025 Calibration) ---
    function renderLabSamples(samples) {
      const box = document.getElementById("labSamplesBody");
      if (!box) return;
      if (!samples || samples.length === 0) {
        box.className = "empty-state";
        box.textContent = "No tagged lab sample scorecards yet. Click Seed CPO 2025 Cohort.";
        return;
      }
      box.className = "table-wrap";
      box.innerHTML =
        '<table><thead><tr><th>Probe</th><th>Shift</th><th>Cat</th><th>Raw</th><th>Action</th></tr></thead><tbody>' +
        samples.map((s) => {
          const link = s.isQuarantined
            ? '<span class="pill p-amber">Quarantined</span>'
            : '<a class="btn" style="padding:4px 8px;font-size:11px;" href="http://localhost:3000/scorecard/' + esc(s.id) + '" target="_blank" rel="noopener noreferrer">Open ↗</a>';
          return '<tr><td><strong>' + esc(s.tag) + '</strong></td><td>' + esc((s.shiftKey || "").replace("|", " · ")) + '</td><td>' + esc(s.category) + ' ' + esc(s.gender) + '</td><td class="mono">' + Number(s.rawScore || 0).toFixed(2) + '</td><td>' + link + '</td></tr>';
        }).join("") +
        '</tbody></table>';
    }

    async function loadLabStatus() {
      const pill = document.getElementById("labStatusPill");
      const line = document.getElementById("labMetricsLine");
      if (!pill || !line) return;
      try {
        const res = await fetch("/__testing/status");
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Status failed");
        const c = data.counts || { total: 0, verified: 0, quarantined: 0 };
        pill.textContent = data.eligibleShiftCount >= 12 ? "12/12 shifts ready" : (c.verified + " verified");
        pill.className = data.eligibleShiftCount >= 12 ? "pill p-green" : (c.total > 0 ? "pill p-amber" : "pill p-blue");
        line.textContent =
          "Formula: " + (data.primaryFormulaLabel || "—") +
          " · Verified: " + c.verified +
          " · Quarantined: " + c.quarantined +
          " · Shifts Ready: " + (data.eligibleShiftCount || 0) + "/" + (data.totalShiftCount || 0) +
          (data.overallAvgRaw ? " · Cohort Avg: " + Number(data.overallAvgRaw).toFixed(2) : "") +
          (data.overallUnweightedShiftAvgRaw ? " · Shift Mean (eq.wt): " + Number(data.overallUnweightedShiftAvgRaw).toFixed(2) : "");
        renderLabSamples(data.sampleScorecards || []);
      } catch (err) {
        pill.textContent = "Error";
        pill.className = "pill p-red";
        line.textContent = err && err.message ? err.message : "Could not load lab status.";
      }
    }

    function renderLabReport(report) {
      const pill = document.getElementById("labVerifyPill");
      const body = document.getElementById("labChecksBody");
      const shiftBox = document.getElementById("labShiftChartBody");
      const cutBox = document.getElementById("labCutoffBody");
      pill.textContent = report.passed + "/" + report.total + " PASS (" + report.durationMs + "ms)";
      pill.className = report.passed === report.total ? "pill p-green" : "pill p-red";

      body.className = "table-wrap";
      body.innerHTML =
        '<table><thead><tr><th>Status</th><th>Check</th><th>Metric</th><th>Details</th></tr></thead><tbody>' +
        report.checks.map((ck) =>
          '<tr><td><span class="pill ' + (ck.pass ? "p-green" : "p-red") + '">' + (ck.pass ? "PASS" : "FAIL") + '</span></td>' +
          '<td><strong>' + esc(ck.name) + '</strong></td>' +
          '<td class="mono">' + esc(ck.metric) + '</td>' +
          '<td>' + esc(ck.detail) + '</td></tr>'
        ).join("") +
        '</tbody></table>';

      const shifts = report.shiftComparison || [];
      if (shifts.length > 0) {
        const vals = shifts.flatMap((s) => [Number(s.rawMean) || 0, s.normMean !== null ? Number(s.normMean) : (Number(s.rawMean) || 0)]);
        const minV = Math.max(0, Math.min(...vals) - 6);
        const maxV = Math.max(...vals) + 6;
        const span = Math.max(1, maxV - minV);
        shiftBox.className = "";
        shiftBox.innerHTML = shifts.map((s) => {
          const rPct = Math.max(4, Math.min(100, ((Number(s.rawMean) - minV) / span) * 100));
          const nPct = s.normMean !== null ? Math.max(4, Math.min(100, ((Number(s.normMean) - minV) / span) * 100)) : 0;
          const dNum = s.deltaAvg !== null ? Number(s.deltaAvg) : null;
          const dStr = dNum !== null ? ((dNum >= 0 ? "+" : "") + dNum.toFixed(2)) : "—";
          return (
            '<div style="padding:6px 0;border-bottom:1px solid var(--border);font-size:12px;">' +
            '<div class="row" style="justify-content:space-between;margin-bottom:4px;">' +
            '<span><strong>' + esc(s.shiftKey.replace("|", " · ")) + '</strong> <span class="sub">(' + s.candidateCount + ' students)</span></span>' +
            '<span class="mono">Raw <strong>' + Number(s.rawMean).toFixed(2) + '</strong>' +
            (s.normMean !== null ? ' → Norm <strong>' + Number(s.normMean).toFixed(2) + '</strong> (' + dStr + ')' : '') +
            '</span></div>' +
            '<div style="position:relative;height:8px;border-radius:99px;background:rgba(148,163,184,.2);overflow:hidden;margin-bottom:2px;">' +
            '<div style="height:100%;width:' + rPct.toFixed(1) + '%;background:#2563eb;border-radius:99px;"></div></div>' +
            (s.normMean !== null
              ? '<div style="position:relative;height:8px;border-radius:99px;background:rgba(148,163,184,.16);overflow:hidden;">' +
                '<div style="height:100%;width:' + nPct.toFixed(1) + '%;background:#10b981;border-radius:99px;"></div></div>'
              : '') +
            '</div>'
          );
        }).join("") +
        '<div class="sub" style="margin-top:8px;">Blue = Raw shift mean · Green = Normalized shift mean (scale ' + Math.floor(minV) + '–' + Math.ceil(maxV) + ')</div>';
      }

      const cuts = report.cutoffComparison || [];
      cutBox.className = "table-wrap";
      cutBox.innerHTML =
        '<table><thead><tr><th>Group</th><th>Official Cutoff</th><th>Lab n</th><th>Raw ≥</th><th>Norm ≥</th></tr></thead><tbody>' +
        cuts.map((r) =>
          '<tr><td><strong>' + esc(r.category + " " + r.gender) + '</strong></td>' +
          '<td class="mono">' + esc(r.officialCutoff) + '</td>' +
          '<td class="mono">' + r.labTotal + '</td>' +
          '<td class="mono">' + esc(r.rawPassPct) + '</td>' +
          '<td class="mono"><strong>' + esc(r.normPassPct) + '</strong></td></tr>'
        ).join("") +
        '</tbody></table>';
      renderLabSamples(report.sampleScorecards || []);
    }

    document.getElementById("btnLabSeed").onclick = async () => {
      const size = Number(document.getElementById("labCohortSize").value || 480);
      toast("Seeding " + size + " SSC CPO 2025 calibrated candidates...");
      const res = await fetch("/__testing/cpo-2025/seed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cohortSize: size }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || "Seed failed");
        return;
      }
      toast("Seeded " + data.verifiedCount + " verified + " + data.quarantinedCount + " quarantined in " + data.durationMs + "ms!");
      await loadLabStatus();
      await loadRmCycles(true);
    };

    document.getElementById("btnLabVerify").onclick = async () => {
      const pill = document.getElementById("labVerifyPill");
      pill.textContent = "Running...";
      pill.className = "pill p-blue";
      const res = await fetch("/__testing/verify", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        pill.textContent = "Error";
        pill.className = "pill p-red";
        toast(data.error || "Verification failed");
        return;
      }
      renderLabReport(data);
      toast(data.passed + "/" + data.total + " verification checks passed!");
      await loadLabStatus();
    };

    document.getElementById("btnLabSwitchEq").onclick = async () => {
      const res = await fetch("/__testing/cpo-2025/switch-formula", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target: "equipercentile" }),
      });
      const data = await res.json();
      toast(res.ok ? ("Switched lab PRIMARY to " + data.primaryFormulaLabel) : (data.error || "Switch failed"));
      await loadLabStatus();
    };

    document.getElementById("btnLabSwitchOld").onclick = async () => {
      const res = await fetch("/__testing/cpo-2025/switch-formula", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target: "old_mean_sd" }),
      });
      const data = await res.json();
      toast(res.ok ? ("Switched lab PRIMARY to " + data.primaryFormulaLabel) : (data.error || "Switch failed"));
      await loadLabStatus();
    };

    document.getElementById("btnLabReset").onclick = async () => {
      const res = await fetch("/__testing/cpo-2025/reset", { method: "POST" });
      const data = await res.json();
      toast(res.ok ? ("Removed " + data.deletedCount + " synthetic lab row(s).") : (data.error || "Reset failed"));
      await loadLabStatus();
    };

    // --- SSC CPO Tier-I 2026 Real RankMitra Benchmark ---
    function updateRm26AnchorLink(anchorSubmissionId) {
      const link = document.getElementById("btnRm26OpenAnchor");
      if (!link) return;
      if (anchorSubmissionId) {
        link.href = "http://localhost:3000/scorecard/" + encodeURIComponent(anchorSubmissionId) + "?view=normalized";
        link.style.display = "inline-flex";
      } else {
        link.style.display = "none";
      }
    }

    async function loadCpo2026Status() {
      const pill = document.getElementById("rm26StatusPill");
      const line = document.getElementById("rm26MetricsLine");
      if (!pill || !line) return;
      try {
        const res = await fetch("/__testing/cpo-2026/status");
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Status failed");
        const cnt = Number(data.count || 0);
        const elig = Number(data.eligibleShiftCount || 0);
        const totSh = Number(data.totalShiftCount || 0);
        pill.textContent = elig >= 12 ? "12/12 shifts ready" : (cnt > 0 ? cnt + " seeded" : "Not seeded");
        pill.className = elig >= 12 ? "pill p-green" : (cnt > 0 ? "pill p-amber" : "pill p-blue");
        line.textContent =
          "Formula: " + (data.primaryFormulaLabel || "—") +
          " · Candidates: " + cnt +
          " · Shifts Ready: " + elig + "/" + totSh +
          (data.overallAvgRaw ? " · Lab Mean: " + Number(data.overallAvgRaw).toFixed(2) + " (RM 51.47)" : "");
        updateRm26AnchorLink(data.anchorSubmissionId || null);
      } catch (err) {
        pill.textContent = "Error";
        pill.className = "pill p-red";
        line.textContent = err && err.message ? err.message : "Could not load CPO 2026 bench status.";
      }
    }

    function renderRm26Report(report) {
      const pill = document.getElementById("rm26VerifyPill");
      const checksBox = document.getElementById("rm26ChecksBody");
      const anchorBox = document.getElementById("rm26AnchorBody");
      const shiftsBox = document.getElementById("rm26ShiftsBody");
      pill.textContent = report.passed + "/" + report.total + " PASS (" + report.durationMs + "ms)";
      pill.className = report.passed === report.total ? "pill p-green" : "pill p-red";
      updateRm26AnchorLink(report.anchorSubmissionId || null);

      checksBox.className = "table-wrap";
      checksBox.innerHTML =
        '<table><thead><tr><th>Status</th><th>Check</th><th>Metric</th><th>Details</th></tr></thead><tbody>' +
        (report.checks || []).map((ck) =>
          '<tr><td><span class="pill ' + (ck.pass ? "p-green" : "p-red") + '">' + (ck.pass ? "PASS" : "FAIL") + '</span></td>' +
          '<td><strong>' + esc(ck.name) + '</strong></td>' +
          '<td class="mono">' + esc(ck.metric) + '</td>' +
          '<td>' + esc(ck.detail) + '</td></tr>'
        ).join("") +
        '</tbody></table>';

      const ac = report.anchorComparison || {};
      anchorBox.className = "table-wrap";
      anchorBox.innerHTML =
        '<table><thead><tr><th>Standing</th><th>Lab (Ours)</th><th>RankMitra Real</th></tr></thead><tbody>' +
        '<tr><td>Raw Score</td><td class="mono">' + esc(ac.rawScore || "—") + '</td><td class="mono">60.25</td></tr>' +
        '<tr><td>Normalized Score</td><td class="mono"><strong>' + esc(ac.labNormScore || "—") + '</strong></td><td class="mono"><strong>' + esc(ac.rmNormScore || "55.68") + '</strong></td></tr>' +
        '<tr><td>Overall Raw %ile</td><td class="mono">' + esc(ac.labRawPct || "—") + '%ile</td><td class="mono">' + esc(ac.rmRawPct || "72.75") + '%ile</td></tr>' +
        '<tr><td>Overall Norm %ile</td><td class="mono">' + esc(ac.labNormPct || "—") + '%ile</td><td class="mono">' + esc(ac.rmNormPct || "58.64") + '%ile</td></tr>' +
        '<tr><td>Within-Shift %ile</td><td class="mono">' + esc(ac.labShiftPct || "—") + '%ile</td><td class="mono">' + esc(ac.rmShiftPct || "59.15") + '%ile</td></tr>' +
        '<tr><td>SC Category Raw %ile</td><td class="mono">' + esc(ac.labCatPct || "—") + '%ile</td><td class="mono">' + esc(ac.rmCatPct || "86.75") + '%ile</td></tr>' +
        '</tbody></table>';

      shiftsBox.className = "table-wrap";
      shiftsBox.innerHTML =
        '<table><thead><tr><th>#</th><th>Shift</th><th>RM Mean (n)</th><th>Lab Mean (n)</th><th>Lab Norm</th><th>Delta</th></tr></thead><tbody>' +
        (report.shiftComparison || []).map((s) => {
          const dNum = s.deltaVsReal !== "—" ? Number(s.deltaVsReal) : null;
          const dStr = dNum !== null ? ((dNum >= 0 ? "+" : "") + dNum.toFixed(2)) : "—";
          return '<tr><td>' + esc(s.realRank) + '</td>' +
            '<td>' + esc((s.shiftKey || "").replace("|", " · ")) + '</td>' +
            '<td class="mono">' + esc(s.realMean) + ' <span class="sub">(' + esc(s.realCount) + ')</span></td>' +
            '<td class="mono">' + esc(s.labMean) + ' <span class="sub">(' + esc(s.labCount) + ')</span></td>' +
            '<td class="mono">' + esc(s.labNormMean) + '</td>' +
            '<td class="mono">' + esc(dStr) + '</td></tr>';
        }).join("") +
        '</tbody></table>';
    }

    document.getElementById("btnRm26Seed").onclick = async () => {
      const size = Number(document.getElementById("rm26CohortSize").value || 1200);
      toast("Seeding " + size + " CPO 2026 RankMitra benchmark candidates...");
      const res = await fetch("/__testing/cpo-2026/seed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cohortSize: size }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || "CPO 2026 seed failed");
        return;
      }
      toast("Seeded " + data.totalInserted + " CPO 2026 candidates (" + data.eligibleShiftCount + "/" + data.totalShiftCount + " shifts) in " + data.durationMs + "ms!");
      await loadCpo2026Status();
      await loadRmCycles(true);
    };

    document.getElementById("btnRm26Verify").onclick = async () => {
      const pill = document.getElementById("rm26VerifyPill");
      pill.textContent = "Running...";
      pill.className = "pill p-blue";
      const res = await fetch("/__testing/cpo-2026/verify", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        pill.textContent = "Error";
        pill.className = "pill p-red";
        toast(data.error || "Parity check failed");
        return;
      }
      renderRm26Report(data);
      toast(data.passed + "/" + data.total + " RankMitra parity checks passed!");
      await loadCpo2026Status();
    };

    document.getElementById("btnRm26Reset").onclick = async () => {
      const res = await fetch("/__testing/cpo-2026/reset", { method: "POST" });
      const data = await res.json();
      toast(res.ok ? ("Removed " + data.deletedCount + " CPO 2026 bench row(s).") : (data.error || "Reset failed"));
      await loadCpo2026Status();
    };

    // Initial boot
    refreshStatusAndLogs();
    loadPair("demo-shift");
    refreshDiff(DEFAULT_KEY);
    loadRmCycles(true);
    loadLabStatus();
    loadCpo2026Status();
    setInterval(refreshStatusAndLogs, 2000);
  </script>
</body>
</html>`;
}

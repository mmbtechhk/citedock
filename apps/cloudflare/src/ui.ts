import { REMOTE_MCP_TOOLS } from "./mcp-http.js";

/**
 * Serves CiteDock's self-contained "Precision Telemetry Instrument" Dashboard UI at `/`.
 * Design system: crisp architectural Light Mode default (#F6F7F9 canvas, #FFFFFF elevated surfaces,
 * #0F172A slate-ink, #1D4ED8 Cobalt organic search, #0D9488 Telemetry Teal AI crawlers) with
 * persistent Carbon Dark Mode (#090B10 canvas, #121620 surfaces), Plus Jakarta Sans + JetBrains Mono,
 * zero external JS frameworks, and zero horizontal overflow on 390px mobile.
 */
export function renderDashboardHtml(options: {
  appUrl: string;
  authRequired: boolean;
}): string {
  const safeAppUrl = options.appUrl
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

  const toolRowsHtml = REMOTE_MCP_TOOLS.map((tool) => {
    const isAnalytics = tool.name.startsWith("get_");
    const scope = isAnalytics ? "D1 analytics" : "Live audit";
    const dotCls = isAnalytics ? "dot-teal" : "dot-cobalt";
    const desc = tool.description
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\u2014|\u2013/g, "-");
    return `<tr><td><code class="mono-tag">${tool.name}</code></td><td><span class="status-inline"><span class="dot ${dotCls}"></span>${scope}</span></td><td class="cell-muted">${desc}</td></tr>`;
  }).join("");

  const brandMarkSvg = `<svg class="brand-mark" viewBox="0 0 32 32" fill="none" aria-hidden="true"><rect class="brand-tile" x="1" y="1" width="30" height="30" rx="7.5" /><path d="M22 8.5 H11.5 A3 3 0 0 0 8.5 11.5 V20.5 A3 3 0 0 0 11.5 23.5 H22" stroke="#F8FAFC" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" /><rect x="13.5" y="12.5" width="7.5" height="2.6" rx="1.3" fill="#3B82F6" /><rect x="13.5" y="16.9" width="10.5" height="2.6" rx="1.3" fill="#14B8A6" /></svg>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>CiteDock &middot; Self-Hosted SEO &amp; GEO Telemetry</title>
  <meta name="description" content="Self-hosted Cloudflare Workers and D1 SEO & GEO funnel telemetry, 14-bot AI crawler matrix, deterministic URL auditor, Fix Kit generator, and remote MCP server." />
  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  <link rel="alternate" type="text/plain" title="llms.txt" href="/llms.txt" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <script>
    (function () {
      try {
        if (localStorage.getItem("citedock_theme") === "dark") {
          document.documentElement.setAttribute("data-theme", "dark");
        }
      } catch (e) {}
    })();
  </script>
  <style>
    :root {
      --bg-canvas: #F6F7F9;
      --bg-rail: #FFFFFF;
      --bg-surface: #FFFFFF;
      --bg-subtle: #F1F4F8;
      --bg-hover: #F8FAFC;
      --bg-row-alert: rgba(217, 119, 6, 0.055);
      --border: rgba(15, 23, 42, 0.08);
      --border-strong: rgba(15, 23, 42, 0.14);
      --shadow-card: 0 1px 2px rgba(15, 23, 42, 0.04), 0 6px 20px rgba(15, 23, 42, 0.03);
      --shadow-float: 0 10px 28px rgba(15, 23, 42, 0.12), 0 2px 6px rgba(15, 23, 42, 0.05);
      --ink: #0F172A;
      --ink-secondary: #475569;
      --ink-muted: #64748B;
      --cobalt: #1D4ED8;
      --cobalt-hover: #1E40AF;
      --cobalt-soft: rgba(29, 78, 216, 0.09);
      --teal: #0D9488;
      --teal-soft: rgba(13, 148, 136, 0.10);
      --slate-bar: #94A3B8;
      --emerald: #059669;
      --emerald-soft: rgba(5, 150, 105, 0.10);
      --amber: #D97706;
      --amber-soft: rgba(217, 119, 6, 0.11);
      --rose: #DC2626;
      --rose-soft: rgba(220, 38, 38, 0.10);
      --serp-link: #1A0DAB;
      --brand-tile-fill: #0F172A;
      --brand-tile-stroke: transparent;
      --chart-grid: rgba(15, 23, 42, 0.07);
      --chart-axis: #64748B;
      --chart-crosshair: rgba(15, 23, 42, 0.22);
      --font-sans: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      --font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      --radius-sm: 6px;
      --radius-md: 10px;
      --radius-lg: 12px;
      --sidebar-w: 244px;
      --ease-out: cubic-bezier(0.22, 1, 0.36, 1);
    }

    [data-theme="dark"] {
      --bg-canvas: #090B10;
      --bg-rail: #0D1017;
      --bg-surface: #121620;
      --bg-subtle: #181E2C;
      --bg-hover: #1A2131;
      --bg-row-alert: rgba(245, 158, 11, 0.07);
      --border: rgba(255, 255, 255, 0.08);
      --border-strong: rgba(255, 255, 255, 0.15);
      --shadow-card: 0 1px 2px rgba(0, 0, 0, 0.34), 0 8px 24px rgba(0, 0, 0, 0.24);
      --shadow-float: 0 14px 36px rgba(0, 0, 0, 0.56), 0 2px 8px rgba(0, 0, 0, 0.36);
      --ink: #F8FAFC;
      --ink-secondary: #CBD5E1;
      --ink-muted: #94A3B8;
      --cobalt: #3B82F6;
      --cobalt-hover: #2563EB;
      --cobalt-soft: rgba(59, 130, 246, 0.15);
      --teal: #14B8A6;
      --teal-soft: rgba(20, 184, 166, 0.15);
      --slate-bar: #64748B;
      --emerald: #10B981;
      --emerald-soft: rgba(16, 185, 129, 0.15);
      --amber: #F59E0B;
      --amber-soft: rgba(245, 158, 11, 0.15);
      --rose: #F87171;
      --rose-soft: rgba(248, 113, 113, 0.15);
      --serp-link: #8AB4F8;
      --brand-tile-fill: #161D2F;
      --brand-tile-stroke: #2A3650;
      --chart-grid: rgba(255, 255, 255, 0.07);
      --chart-axis: #94A3B8;
      --chart-crosshair: rgba(255, 255, 255, 0.26);
    }

    *, *::before, *::after {
      box-sizing: border-box;
    }

    html {
      scroll-behavior: smooth;
    }

    html, body {
      margin: 0;
      padding: 0;
      background-color: var(--bg-canvas);
      color: var(--ink);
      font-family: var(--font-sans);
      font-size: 14px;
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
      text-rendering: optimizeLegibility;
      overflow-x: hidden;
    }

    a {
      color: var(--cobalt);
      text-decoration: none;
      transition: color 160ms var(--ease-out);
    }

    a:hover {
      color: var(--cobalt-hover);
      text-decoration: underline;
    }

    code, pre {
      font-family: var(--font-mono);
    }

    button, input, select {
      font-family: inherit;
    }

    :focus-visible {
      outline: 2px solid var(--cobalt);
      outline-offset: 2px;
    }

    /* App Shell */
    .app-shell {
      display: flex;
      min-height: 100vh;
      width: 100%;
      max-width: 100vw;
      overflow-x: clip;
    }

    /* Desktop Left Sidebar Rail */
    .sidebar {
      position: fixed;
      top: 0;
      left: 0;
      bottom: 0;
      width: var(--sidebar-w);
      background-color: var(--bg-rail);
      border-right: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      padding: 18px 14px 16px;
      z-index: 30;
      transition: background-color 180ms var(--ease-out), border-color 180ms var(--ease-out);
    }

    .brand-lockup {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 2px 6px 14px;
      text-decoration: none;
    }

    .brand-mark {
      width: 30px;
      height: 30px;
      flex-shrink: 0;
      display: block;
    }

    .brand-tile {
      fill: var(--brand-tile-fill);
      stroke: var(--brand-tile-stroke);
      stroke-width: 1;
    }

    .brand-wordmark {
      font-size: 19px;
      font-weight: 700;
      letter-spacing: -0.03em;
      color: var(--ink);
      line-height: 1;
    }

    .brand-wordmark span {
      font-weight: 500;
      color: var(--cobalt);
    }

    .site-card {
      background-color: var(--bg-subtle);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      padding: 10px 12px;
      margin-bottom: 16px;
    }

    .site-domain {
      font-family: var(--font-mono);
      font-size: 13px;
      font-weight: 500;
      color: var(--ink);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      margin-bottom: 5px;
    }

    .site-mode-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 13px;
      color: var(--ink-secondary);
    }

    .site-connect-link {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      margin-top: 8px;
      padding: 0;
      border: none;
      background: transparent;
      color: var(--cobalt);
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      transition: color 160ms var(--ease-out);
    }

    .site-connect-link:hover {
      color: var(--cobalt-hover);
      text-decoration: underline;
    }

    .sidebar-nav {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }

    .nav-item {
      appearance: none;
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      padding: 9px 11px;
      border: none;
      border-radius: 8px;
      background: transparent;
      color: var(--ink-secondary);
      font-size: 14px;
      font-weight: 500;
      text-align: left;
      cursor: pointer;
      transition: color 160ms var(--ease-out), background-color 160ms var(--ease-out);
    }

    .nav-item svg {
      width: 16px;
      height: 16px;
      flex-shrink: 0;
      stroke: currentColor;
    }

    .nav-item:hover {
      background-color: var(--bg-subtle);
      color: var(--ink);
    }

    .nav-item.active {
      background-color: var(--cobalt-soft);
      color: var(--cobalt);
      font-weight: 600;
    }

    .sidebar-footer {
      margin-top: auto;
      padding-top: 14px;
      border-top: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .theme-seg {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 2px;
      padding: 3px;
      border-radius: 8px;
      background-color: var(--bg-subtle);
      border: 1px solid var(--border);
    }

    .theme-opt {
      appearance: none;
      border: none;
      border-radius: 6px;
      background: transparent;
      color: var(--ink-muted);
      font-size: 13px;
      font-weight: 500;
      padding: 5px 8px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      cursor: pointer;
      transition: color 160ms var(--ease-out), background-color 160ms var(--ease-out), box-shadow 160ms var(--ease-out);
    }

    .theme-opt svg {
      width: 14px;
      height: 14px;
    }

    .theme-opt.active {
      background-color: var(--bg-surface);
      color: var(--ink);
      font-weight: 600;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
    }

    .sidebar-links {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 4px;
      font-size: 13px;
      color: var(--ink-muted);
    }

    .sidebar-links-group {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .sidebar-links a {
      color: var(--ink-muted);
    }

    .sidebar-links a:hover {
      color: var(--ink);
      text-decoration: none;
    }

    /* Mobile Header & Strip (< 1024px) */
    .mobile-header {
      display: none;
      position: sticky;
      top: 0;
      z-index: 35;
      background-color: var(--bg-rail);
      border-bottom: 1px solid var(--border);
      width: 100%;
      max-width: 100vw;
    }

    .mobile-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 14px;
      height: 52px;
    }

    .mobile-top .brand-lockup {
      padding: 0;
    }

    .mobile-top .brand-mark {
      width: 26px;
      height: 26px;
    }

    .mobile-top .brand-wordmark {
      font-size: 17px;
    }

    .mobile-right {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    .mobile-site-status {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 13px;
      color: var(--ink-secondary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 145px;
    }

    .icon-btn {
      appearance: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 34px;
      height: 34px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background-color: var(--bg-surface);
      color: var(--ink-secondary);
      cursor: pointer;
      flex-shrink: 0;
      transition: color 160ms var(--ease-out), background-color 160ms var(--ease-out), border-color 160ms var(--ease-out), transform 160ms var(--ease-out);
    }

    .icon-btn:hover {
      color: var(--ink);
      background-color: var(--bg-subtle);
      border-color: var(--border-strong);
    }

    .icon-btn svg {
      width: 16px;
      height: 16px;
    }

    .icon-btn.spinning svg {
      animation: spin 700ms linear infinite;
    }

    @keyframes spin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }

    .mobile-nav {
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 0 12px 10px;
      overflow-x: auto;
      scrollbar-width: none;
      -webkit-overflow-scrolling: touch;
    }

    .mobile-nav::-webkit-scrollbar {
      display: none;
    }

    .mobile-nav .nav-item {
      width: auto;
      padding: 7px 11px;
      font-size: 13px;
      white-space: nowrap;
      flex-shrink: 0;
    }

    /* Main Stage */
    .main-stage {
      flex: 1;
      margin-left: var(--sidebar-w);
      min-width: 0;
      width: 100%;
      max-width: 100%;
      padding: 28px 36px 56px;
    }

    .main-inner {
      max-width: 1180px;
      margin: 0 auto;
      width: 100%;
      min-width: 0;
    }

    /* Auth Bar */
    .auth-bar {
      display: none;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      flex-wrap: wrap;
      padding: 14px 18px;
      margin-bottom: 20px;
      border-radius: var(--radius-lg);
      border: 1px solid var(--cobalt);
      background-color: var(--cobalt-soft);
      font-size: 14px;
    }

    .auth-bar.visible {
      display: flex;
    }

    /* Panels & Page Header */
    .tab-panel {
      display: none;
    }

    .tab-panel.active {
      display: block;
    }

    .page-header {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
      margin-bottom: 22px;
    }

    .page-title {
      margin: 0;
      font-size: 26px;
      font-weight: 700;
      letter-spacing: -0.03em;
      line-height: 1.2;
      color: var(--ink);
    }

    .page-sub {
      margin: 4px 0 0;
      font-size: 14px;
      color: var(--ink-muted);
    }

    .controls-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    /* Segmented Control */
    .seg-control {
      display: inline-flex;
      align-items: center;
      padding: 3px;
      border-radius: 9px;
      background-color: var(--bg-subtle);
      border: 1px solid var(--border);
      gap: 2px;
      max-width: 100%;
      overflow-x: auto;
      scrollbar-width: none;
    }

    .seg-control::-webkit-scrollbar {
      display: none;
    }

    .seg-btn {
      appearance: none;
      border: none;
      border-radius: 6px;
      background: transparent;
      color: var(--ink-secondary);
      padding: 6px 11px;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      transition: color 160ms var(--ease-out), background-color 160ms var(--ease-out), box-shadow 160ms var(--ease-out);
    }

    .seg-btn:hover {
      color: var(--ink);
    }

    .seg-btn.active {
      background-color: var(--bg-surface);
      color: var(--ink);
      font-weight: 600;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
    }

    .seg-count {
      font-variant-numeric: tabular-nums;
      font-size: 12px;
      color: var(--ink-muted);
    }

    .seg-btn.active .seg-count {
      color: var(--cobalt);
    }

    /* Buttons */
    .btn {
      appearance: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      border: 1px solid var(--border-strong);
      border-radius: 8px;
      background-color: var(--bg-surface);
      color: var(--ink);
      padding: 8px 14px;
      font-size: 13.5px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      transition: color 160ms var(--ease-out), background-color 160ms var(--ease-out), border-color 160ms var(--ease-out), transform 140ms var(--ease-out);
    }

    .btn:hover:not(:disabled) {
      background-color: var(--bg-subtle);
    }

    .btn:active:not(:disabled) {
      transform: translateY(0.5px);
    }

    .btn-primary {
      background-color: var(--cobalt);
      border-color: var(--cobalt);
      color: #FFFFFF;
      font-weight: 600;
    }

    .btn-primary:hover:not(:disabled) {
      background-color: var(--cobalt-hover);
      border-color: var(--cobalt-hover);
    }

    .btn-ghost {
      border-color: transparent;
      background: transparent;
      color: var(--cobalt);
      padding: 5px 9px;
      font-size: 13px;
      font-weight: 600;
    }

    .btn-ghost:hover:not(:disabled) {
      background-color: var(--cobalt-soft);
    }

    .btn-sm {
      padding: 6px 11px;
      font-size: 13px;
    }

    .btn:disabled {
      opacity: 0.55;
      cursor: wait;
    }

    .btn svg {
      width: 15px;
      height: 15px;
      flex-shrink: 0;
    }

    /* Status Dots & Inline Indicators */
    .dot {
      display: inline-block;
      width: 7px;
      height: 7px;
      border-radius: 50%;
      flex-shrink: 0;
    }

    .dot-emerald { background-color: var(--emerald); }
    .dot-cobalt { background-color: var(--cobalt); }
    .dot-teal { background-color: var(--teal); }
    .dot-amber { background-color: var(--amber); }
    .dot-rose { background-color: var(--rose); }
    .dot-muted { background-color: var(--slate-bar); }

    .status-inline {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-size: 13px;
      font-weight: 500;
      color: var(--ink-secondary);
      white-space: nowrap;
    }

    /* Surface Cards */
    .surface {
      background-color: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      box-shadow: var(--shadow-card);
      min-width: 0;
      max-width: 100%;
      transition: background-color 180ms var(--ease-out), border-color 180ms var(--ease-out);
    }

    .surface-pad {
      padding: 20px 22px;
    }

    .section-gap {
      margin-top: 20px;
    }

    .card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      margin-bottom: 16px;
    }

    .card-title {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
      letter-spacing: -0.015em;
      color: var(--ink);
    }

    .card-sub {
      margin: 3px 0 0;
      font-size: 13px;
      color: var(--ink-muted);
    }

    /* 4-Column KPI Grid (4 -> 2 -> 1, zero orphan 5th cell) */
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 14px;
    }

    .kpi-card {
      background-color: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      padding: 18px 20px;
      box-shadow: var(--shadow-card);
      min-width: 0;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }

    .kpi-label {
      font-size: 13px;
      font-weight: 500;
      color: var(--ink-muted);
      margin-bottom: 8px;
    }

    .kpi-main-row {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 10px;
    }

    .kpi-value {
      font-size: 30px;
      font-weight: 700;
      letter-spacing: -0.03em;
      line-height: 1.08;
      font-variant-numeric: tabular-nums;
      color: var(--ink);
    }

    .kpi-slash {
      font-size: 18px;
      font-weight: 500;
      color: var(--ink-muted);
    }

    .kpi-spark {
      width: 78px;
      height: 28px;
      flex-shrink: 0;
      display: block;
    }

    .kpi-sub {
      margin-top: 10px;
      font-size: 13px;
      color: var(--ink-muted);
      font-variant-numeric: tabular-nums;
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .kpi-action-link {
      appearance: none;
      border: none;
      background: transparent;
      padding: 0;
      font-size: 13px;
      font-weight: 600;
      color: var(--amber);
      display: inline-flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      transition: opacity 160ms var(--ease-out);
    }

    .kpi-action-link:hover {
      opacity: 0.82;
      text-decoration: underline;
    }

    .micro-bar {
      display: flex;
      width: 100%;
      height: 5px;
      border-radius: 99px;
      overflow: hidden;
      background-color: var(--bg-subtle);
      margin-top: 10px;
      gap: 1px;
    }

    .micro-bar-seg {
      height: 100%;
      transition: width 220ms var(--ease-out);
    }

    /* Interactive Dual-Series Smooth Area/Line Chart */
    .chart-card {
      padding: 20px 22px 18px;
    }

    .chart-legend {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .legend-toggle {
      appearance: none;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 5px 10px;
      border-radius: 7px;
      border: 1px solid var(--border);
      background-color: var(--bg-subtle);
      color: var(--ink);
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      transition: opacity 160ms var(--ease-out), border-color 160ms var(--ease-out), background-color 160ms var(--ease-out);
    }

    .legend-toggle.off {
      opacity: 0.42;
      background-color: transparent;
    }

    .chart-stage {
      position: relative;
      width: 100%;
      user-select: none;
    }

    .chart-svg {
      display: block;
      width: 100%;
      height: 236px;
      overflow: visible;
    }

    .chart-tooltip {
      position: absolute;
      top: 12px;
      left: 0;
      pointer-events: none;
      opacity: 0;
      transform: translateY(2px);
      background-color: var(--bg-surface);
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-md);
      box-shadow: var(--shadow-float);
      padding: 10px 13px;
      min-width: 196px;
      z-index: 10;
      transition: opacity 120ms var(--ease-out), transform 120ms var(--ease-out);
    }

    .chart-tooltip.visible {
      opacity: 1;
      transform: translateY(0);
    }

    .tt-date {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--ink);
      margin-bottom: 6px;
      font-variant-numeric: tabular-nums;
    }

    .tt-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      font-size: 13px;
      color: var(--ink-secondary);
      margin-top: 3px;
      font-variant-numeric: tabular-nums;
    }

    .tt-row strong {
      color: var(--ink);
      font-weight: 600;
    }

    .tt-divider {
      height: 1px;
      background-color: var(--border);
      margin: 6px 0;
    }

    /* Unified Funnel & Insights Toolbar + Tables */
    .table-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      padding: 16px 20px;
      border-bottom: 1px solid var(--border);
    }

    .search-field {
      position: relative;
      display: flex;
      align-items: center;
      min-width: 210px;
      flex: 0 1 260px;
    }

    .search-field svg {
      position: absolute;
      left: 10px;
      width: 15px;
      height: 15px;
      color: var(--ink-muted);
      pointer-events: none;
    }

    .search-input {
      width: 100%;
      padding: 7px 11px 7px 32px;
      border-radius: 8px;
      border: 1px solid var(--border-strong);
      background-color: var(--bg-canvas);
      color: var(--ink);
      font-size: 13px;
      transition: border-color 160ms var(--ease-out), background-color 160ms var(--ease-out);
    }

    .search-input:focus {
      outline: none;
      border-color: var(--cobalt);
      background-color: var(--bg-surface);
    }

    .table-wrap {
      width: 100%;
      max-width: 100%;
      overflow-x: auto;
      -webkit-overflow-scrolling: touch;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13.5px;
      font-variant-numeric: tabular-nums;
    }

    th {
      text-align: left;
      font-size: 13px;
      font-weight: 500;
      color: var(--ink-muted);
      background-color: var(--bg-subtle);
      padding: 10px 16px;
      border-bottom: 1px solid var(--border);
      white-space: nowrap;
    }

    td {
      padding: 12px 16px;
      border-bottom: 1px solid var(--border);
      vertical-align: middle;
      color: var(--ink);
    }

    tbody tr {
      transition: background-color 140ms var(--ease-out);
    }

    tbody tr:hover {
      background-color: var(--bg-hover);
    }

    tbody tr:last-child td {
      border-bottom: none;
    }

    tr.row-blindspot {
      background-color: var(--bg-row-alert);
    }

    tr.row-blindspot td:first-child {
      box-shadow: inset 3px 0 0 var(--amber);
    }

    .num {
      text-align: right;
      white-space: nowrap;
    }

    .path-cell {
      min-width: 190px;
    }

    .path-mono {
      font-family: var(--font-mono);
      font-size: 13px;
      font-weight: 500;
      color: var(--ink);
      word-break: break-word;
    }

    .cell-sub {
      display: block;
      font-size: 12px;
      color: var(--ink-muted);
      margin-top: 2px;
    }

    .cell-sub-warn {
      color: var(--amber);
    }

    .cell-muted {
      color: var(--ink-secondary);
    }

    .score-inline {
      display: inline-flex;
      align-items: center;
      justify-content: flex-end;
      gap: 6px;
      font-weight: 600;
    }

    .score-grade {
      font-weight: 500;
      color: var(--ink-muted);
      font-size: 12.5px;
    }

    .ai-mini-bar {
      display: flex;
      width: 76px;
      height: 4px;
      border-radius: 99px;
      overflow: hidden;
      background-color: var(--bg-subtle);
      margin: 4px 0 2px auto;
      gap: 1px;
    }

    .mono-tag {
      font-family: var(--font-mono);
      font-size: 12.5px;
      font-weight: 500;
      color: var(--ink);
    }

    .delta-pos {
      color: var(--emerald);
      font-weight: 600;
    }

    .delta-neg {
      color: var(--rose);
      font-weight: 600;
    }

    .empty-state {
      padding: 28px 20px;
      text-align: center;
      color: var(--ink-muted);
      font-size: 14px;
    }

    /* 14-Bot Telemetry Tier Columns (Hairline-divided, zero nested card cages) */
    .health-bar-wrap {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 13px;
      color: var(--ink-secondary);
      font-variant-numeric: tabular-nums;
    }

    .health-bar {
      width: 96px;
      height: 6px;
      border-radius: 99px;
      background-color: var(--rose);
      overflow: hidden;
    }

    .health-bar-ok {
      height: 100%;
      background-color: var(--emerald);
    }

    .tier-columns {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      border-top: 1px solid var(--border);
    }

    .tier-col {
      padding: 18px 20px;
      border-right: 1px solid var(--border);
      min-width: 0;
    }

    .tier-col:last-child {
      border-right: none;
    }

    .tier-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 14px;
    }

    .tier-title {
      font-size: 14px;
      font-weight: 600;
      color: var(--ink);
    }

    .tier-total {
      font-size: 13px;
      font-variant-numeric: tabular-nums;
      color: var(--ink-muted);
    }

    .bot-telemetry-row {
      padding: 8px 0;
      border-top: 1px solid var(--border);
    }

    .bot-telemetry-row:first-of-type {
      border-top: none;
      padding-top: 0;
    }

    .bot-row-top {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
      font-size: 13px;
    }

    .bot-name {
      font-weight: 600;
      color: var(--ink);
    }

    .bot-vendor {
      font-size: 12px;
      color: var(--ink-muted);
    }

    .bot-metric {
      font-variant-numeric: tabular-nums;
      font-weight: 600;
      color: var(--ink);
      white-space: nowrap;
    }

    .bot-bar-track {
      height: 4px;
      width: 100%;
      border-radius: 99px;
      background-color: var(--bg-subtle);
      margin-top: 6px;
      overflow: hidden;
    }

    .bot-bar-fill {
      height: 100%;
      border-radius: 99px;
    }

    /* Command-Style URL & Compare Bars */
    .command-bar {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 6px 6px 14px;
      background-color: var(--bg-surface);
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-lg);
      box-shadow: var(--shadow-card);
      transition: border-color 160ms var(--ease-out), box-shadow 160ms var(--ease-out);
    }

    .command-bar:focus-within {
      border-color: var(--cobalt);
      box-shadow: 0 0 0 3px var(--cobalt-soft);
    }

    .command-icon {
      width: 17px;
      height: 17px;
      color: var(--ink-muted);
      flex-shrink: 0;
    }

    .command-input {
      flex: 1 1 240px;
      min-width: 0;
      border: none;
      background: transparent;
      color: var(--ink);
      font-size: 14px;
      padding: 8px 4px;
    }

    .command-input:focus {
      outline: none;
    }

    .command-divider {
      width: 1px;
      height: 24px;
      background-color: var(--border-strong);
      flex-shrink: 0;
    }

    .select-wrap {
      position: relative;
      display: inline-flex;
      align-items: center;
      flex-shrink: 0;
    }

    .custom-select {
      appearance: none;
      -webkit-appearance: none;
      border: none;
      background: transparent;
      color: var(--ink-secondary);
      font-size: 13.5px;
      font-weight: 500;
      padding: 8px 28px 8px 8px;
      border-radius: 7px;
      cursor: pointer;
    }

    .custom-select:hover {
      color: var(--ink);
      background-color: var(--bg-subtle);
    }

    .custom-select:focus {
      outline: none;
    }

    .select-chevron {
      position: absolute;
      right: 8px;
      width: 14px;
      height: 14px;
      color: var(--ink-muted);
      pointer-events: none;
    }

    .vs-divider {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      border-radius: 99px;
      background-color: var(--bg-subtle);
      color: var(--ink-muted);
      font-size: 12px;
      font-weight: 600;
      flex-shrink: 0;
    }

    .status-line {
      margin-top: 10px;
      font-size: 13px;
      color: var(--ink-muted);
    }

    .status-line.error {
      color: var(--rose);
    }

    /* Audit Scorecard & Circular Progress Ring */
    .scorecard {
      display: grid;
      grid-template-columns: minmax(250px, 1.15fr) 2fr;
      overflow: hidden;
    }

    .scorecard-hero {
      padding: 22px 24px;
      display: flex;
      align-items: center;
      gap: 18px;
      border-right: 1px solid var(--border);
      min-width: 0;
    }

    .ring-wrap {
      position: relative;
      width: 98px;
      height: 98px;
      flex-shrink: 0;
    }

    .ring-svg {
      width: 98px;
      height: 98px;
      transform: rotate(-90deg);
    }

    .ring-track {
      fill: none;
      stroke: var(--bg-subtle);
      stroke-width: 8;
    }

    .ring-progress {
      fill: none;
      stroke-width: 8;
      stroke-linecap: round;
      transition: stroke-dashoffset 520ms var(--ease-out);
    }

    .ring-center {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
    }

    .ring-score {
      font-size: 26px;
      font-weight: 700;
      letter-spacing: -0.03em;
      line-height: 1;
      font-variant-numeric: tabular-nums;
      color: var(--ink);
    }

    .ring-grade {
      font-size: 12px;
      font-weight: 600;
      color: var(--ink-muted);
      margin-top: 3px;
    }

    .scorecard-meta {
      min-width: 0;
    }

    .scorecard-url {
      font-family: var(--font-mono);
      font-size: 13px;
      font-weight: 500;
      color: var(--ink);
      word-break: break-all;
    }

    .scorecard-purpose {
      margin-top: 6px;
      font-size: 13px;
      color: var(--ink-secondary);
      font-weight: 500;
    }

    .scorecard-time {
      margin-top: 4px;
      font-size: 12px;
      color: var(--ink-muted);
    }

    .scorecard-tiles {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .metric-tile {
      padding: 18px 22px;
      border-right: 1px solid var(--border);
      border-bottom: 1px solid var(--border);
      min-width: 0;
    }

    .metric-tile:nth-child(2n) {
      border-right: none;
    }

    .metric-tile:nth-last-child(-n+2) {
      border-bottom: none;
    }

    .metric-tile-label {
      font-size: 13px;
      color: var(--ink-muted);
      margin-bottom: 6px;
    }

    .metric-tile-val {
      font-size: 24px;
      font-weight: 700;
      letter-spacing: -0.025em;
      font-variant-numeric: tabular-nums;
      color: var(--ink);
      line-height: 1.15;
    }

    .metric-tile-sub {
      margin-top: 4px;
      font-size: 13px;
      color: var(--ink-muted);
    }

    /* Two-Column Split */
    .split-2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 18px;
    }

    /* Expandable GEO Dimensions */
    .dim-item {
      border-top: 1px solid var(--border);
    }

    .dim-item:first-of-type {
      border-top: none;
    }

    .dim-summary {
      list-style: none;
      cursor: pointer;
      padding: 12px 0;
      display: block;
    }

    .dim-summary::-webkit-details-marker {
      display: none;
    }

    .dim-row-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 7px;
      font-size: 14px;
    }

    .dim-name {
      font-weight: 500;
      color: var(--ink);
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .dim-chevron {
      width: 14px;
      height: 14px;
      color: var(--ink-muted);
      transition: transform 160ms var(--ease-out);
    }

    .dim-item[open] .dim-chevron {
      transform: rotate(90deg);
    }

    .dim-score-val {
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      color: var(--ink);
    }

    .meter-track {
      height: 7px;
      width: 100%;
      border-radius: 99px;
      background-color: var(--bg-subtle);
      overflow: hidden;
    }

    .meter-fill {
      height: 100%;
      border-radius: 99px;
      transition: width 320ms var(--ease-out);
    }

    .dim-detail {
      padding: 2px 0 14px 20px;
      font-size: 13px;
      color: var(--ink-secondary);
    }

    .dim-finding {
      margin-top: 8px;
      padding-left: 10px;
      border-left: 2px solid var(--border-strong);
    }

    .dim-finding-title {
      font-weight: 600;
      color: var(--ink);
    }

    /* Realistic Google SERP Preview */
    .serp-box {
      padding: 16px 18px;
      border-radius: var(--radius-md);
      background-color: var(--bg-canvas);
      border: 1px solid var(--border);
    }

    .serp-source {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 6px;
      font-size: 12.5px;
      color: var(--ink-muted);
      word-break: break-all;
    }

    .serp-favicon {
      width: 18px;
      height: 18px;
      border-radius: 50%;
      background-color: var(--bg-subtle);
      border: 1px solid var(--border-strong);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 10px;
      font-weight: 700;
      color: var(--ink-secondary);
      flex-shrink: 0;
    }

    .serp-title {
      font-size: 17px;
      font-weight: 500;
      color: var(--serp-link);
      line-height: 1.3;
      margin-bottom: 5px;
    }

    .serp-desc {
      font-size: 13.5px;
      color: var(--ink-secondary);
      line-height: 1.48;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    .meta-kv-row {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 14px;
      margin-top: 12px;
      font-size: 13px;
      color: var(--ink-secondary);
    }

    .discovery-divider {
      height: 1px;
      background-color: var(--border);
      margin: 18px 0;
    }

    /* Compact 14-Bot Access Matrix */
    .access-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 8px 0;
      border-top: 1px solid var(--border);
      font-size: 13.5px;
    }

    .access-row:first-of-type {
      border-top: none;
      padding-top: 0;
    }

    /* IDE-Grade Dark Fix Kit & Code Frame */
    .ide-frame {
      background-color: #0E1117;
      border: 1px solid rgba(255, 255, 255, 0.10);
      border-radius: var(--radius-lg);
      overflow: hidden;
      box-shadow: var(--shadow-card);
      color: #E6EDF3;
    }

    .ide-topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 0 12px;
      background-color: #161B22;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      min-height: 44px;
      flex-wrap: wrap;
    }

    .ide-left {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
      overflow-x: auto;
      scrollbar-width: none;
    }

    .ide-left::-webkit-scrollbar {
      display: none;
    }

    .ide-dots {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding-left: 4px;
      flex-shrink: 0;
    }

    .ide-dots span {
      width: 9px;
      height: 9px;
      border-radius: 50%;
      background-color: rgba(255, 255, 255, 0.18);
    }

    .ide-tabs {
      display: inline-flex;
      align-items: stretch;
      gap: 2px;
    }

    .ide-tab {
      appearance: none;
      border: none;
      border-top: 2px solid transparent;
      background: transparent;
      color: #8B949E;
      font-family: var(--font-mono);
      font-size: 12.5px;
      padding: 11px 12px;
      cursor: pointer;
      white-space: nowrap;
      transition: color 150ms var(--ease-out), background-color 150ms var(--ease-out), border-color 150ms var(--ease-out);
    }

    .ide-tab:hover {
      color: #E6EDF3;
    }

    .ide-tab.active {
      background-color: #0E1117;
      color: #F8FAFC;
      border-top-color: #3B82F6;
    }

    .ide-actions {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 0;
    }

    .ide-btn {
      appearance: none;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 10px;
      border-radius: 6px;
      border: 1px solid rgba(255, 255, 255, 0.14);
      background-color: rgba(255, 255, 255, 0.05);
      color: #E6EDF3;
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      transition: background-color 150ms var(--ease-out), border-color 150ms var(--ease-out), color 150ms var(--ease-out);
    }

    .ide-btn:hover {
      background-color: rgba(255, 255, 255, 0.11);
      border-color: rgba(255, 255, 255, 0.24);
    }

    .ide-btn.copied {
      border-color: rgba(16, 185, 129, 0.55);
      color: #34D399;
    }

    .ide-btn svg {
      width: 14px;
      height: 14px;
    }

    .ide-subbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      padding: 10px 16px;
      background-color: #121720;
      border-bottom: 1px solid rgba(255, 255, 255, 0.06);
      font-size: 13px;
      color: #94A3B8;
    }

    .ide-seg {
      display: inline-flex;
      padding: 2px;
      border-radius: 7px;
      background-color: #0E1117;
      border: 1px solid rgba(255, 255, 255, 0.10);
      gap: 2px;
    }

    .ide-seg-btn {
      appearance: none;
      border: none;
      border-radius: 5px;
      background: transparent;
      color: #94A3B8;
      font-size: 12px;
      font-weight: 500;
      padding: 4px 10px;
      cursor: pointer;
      white-space: nowrap;
      transition: color 150ms var(--ease-out), background-color 150ms var(--ease-out);
    }

    .ide-seg-btn.active {
      background-color: #1F2937;
      color: #F8FAFC;
      font-weight: 600;
    }

    .ide-code-scroll {
      max-height: 400px;
      overflow: auto;
      padding: 14px 0;
      scrollbar-width: thin;
      scrollbar-color: rgba(255, 255, 255, 0.22) transparent;
    }

    .ide-code-grid {
      display: grid;
      grid-template-columns: auto 1fr;
      font-family: var(--font-mono);
      font-size: 12.5px;
      line-height: 1.62;
    }

    .ide-gutter {
      padding: 0 14px 0 16px;
      text-align: right;
      color: #485569;
      user-select: none;
      border-right: 1px solid rgba(255, 255, 255, 0.06);
      font-variant-numeric: tabular-nums;
      white-space: pre;
    }

    .ide-code-body {
      margin: 0;
      padding: 0 18px 0 16px;
      color: #E6EDF3;
      white-space: pre;
      min-width: 0;
    }

    /* Compare: Diverging Delta Chart */
    .diverge-row {
      padding: 12px 0;
      border-top: 1px solid var(--border);
    }

    .diverge-row:first-of-type {
      border-top: none;
      padding-top: 2px;
    }

    .diverge-top {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 10px;
      font-size: 13.5px;
      margin-bottom: 8px;
    }

    .diverge-scores {
      font-size: 13px;
      color: var(--ink-muted);
      font-variant-numeric: tabular-nums;
    }

    .diverge-track {
      position: relative;
      height: 10px;
      border-radius: 99px;
      background-color: var(--bg-subtle);
      overflow: hidden;
    }

    .diverge-axis {
      position: absolute;
      left: 50%;
      top: 0;
      bottom: 0;
      width: 1.5px;
      background-color: var(--border-strong);
      z-index: 2;
    }

    .diverge-bar {
      position: absolute;
      top: 0;
      bottom: 0;
      border-radius: 99px;
      transition: width 300ms var(--ease-out);
    }

    .diverge-bar-pos {
      left: 50%;
      background-color: var(--cobalt);
      border-top-left-radius: 0;
      border-bottom-left-radius: 0;
    }

    .diverge-bar-neg {
      right: 50%;
      background-color: var(--rose);
      border-top-right-radius: 0;
      border-bottom-right-radius: 0;
    }

    .overtake-item {
      padding: 12px 0;
      border-top: 1px solid var(--border);
    }

    .overtake-item:first-of-type {
      border-top: none;
      padding-top: 2px;
    }

    .overtake-top {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }

    .overtake-rank {
      font-family: var(--font-mono);
      font-size: 12px;
      font-weight: 600;
      color: var(--cobalt);
      margin-right: 6px;
    }

    .overtake-title {
      font-size: 14px;
      font-weight: 600;
      color: var(--ink);
    }

    .overtake-gain {
      font-size: 13px;
      font-weight: 600;
      color: var(--emerald);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    .overtake-why {
      margin: 5px 0 0;
      font-size: 13px;
      color: var(--ink-secondary);
      max-width: 65ch;
    }

    /* MCP & Sync Section */
    .mcp-test-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      margin-top: 14px;
      padding-top: 14px;
      border-top: 1px solid var(--border);
    }

    .connector-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 0;
      border-top: 1px solid var(--border);
    }

    .connector-row:first-of-type {
      border-top: none;
      padding-top: 0;
    }

    .connector-name {
      font-size: 14px;
      font-weight: 600;
      color: var(--ink);
    }

    .connector-detail {
      font-size: 12.5px;
      color: var(--ink-muted);
      margin-top: 2px;
      word-break: break-word;
    }

    .details-card summary {
      list-style: none;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 16px 20px;
    }

    .details-card summary::-webkit-details-marker {
      display: none;
    }

    .details-card[open] summary {
      border-bottom: 1px solid var(--border);
    }

    .details-card[open] .summary-chevron {
      transform: rotate(90deg);
    }

    .summary-chevron {
      width: 16px;
      height: 16px;
      color: var(--ink-muted);
      transition: transform 160ms var(--ease-out);
      flex-shrink: 0;
    }

    .footer-meta {
      margin-top: 32px;
      padding-top: 16px;
      border-top: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      font-size: 13px;
      color: var(--ink-muted);
    }

    /* Responsive Breakpoints */
    @media (max-width: 1120px) {
      .kpi-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .scorecard {
        grid-template-columns: 1fr;
      }
      .scorecard-hero {
        border-right: none;
        border-bottom: 1px solid var(--border);
      }
    }

    @media (max-width: 1023px) {
      .app-shell {
        flex-direction: column;
      }
      .sidebar {
        display: none;
      }
      .mobile-header {
        display: block;
      }
      .main-stage {
        margin-left: 0;
        padding: 18px 16px 48px;
      }
      .tier-columns {
        grid-template-columns: 1fr;
      }
      .tier-col {
        border-right: none;
        border-bottom: 1px solid var(--border);
      }
      .tier-col:last-child {
        border-bottom: none;
      }
      .split-2 {
        grid-template-columns: 1fr;
      }
    }

    @media (max-width: 640px) {
      .page-title {
        font-size: 23px;
      }
      .kpi-grid {
        grid-template-columns: 1fr;
      }
      .kpi-value {
        font-size: 26px;
      }
      .surface-pad, .chart-card {
        padding: 16px;
      }
      .table-toolbar {
        padding: 14px 16px;
      }
      .search-field {
        flex: 1 1 100%;
        min-width: 0;
      }
      .command-bar {
        flex-wrap: wrap;
        padding: 10px 12px;
      }
      .command-divider {
        display: none;
      }
      .command-input {
        flex: 1 1 100%;
      }
      .select-wrap {
        flex: 1 1 auto;
      }
      .custom-select {
        width: 100%;
      }
      .command-bar .btn-primary {
        width: 100%;
      }
      .scorecard-tiles {
        grid-template-columns: 1fr;
      }
      .metric-tile {
        border-right: none;
        border-bottom: 1px solid var(--border);
      }
      .metric-tile:last-child {
        border-bottom: none;
      }
      th, td {
        padding: 10px 12px;
      }
      .chart-svg {
        height: 204px;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      html {
        scroll-behavior: auto;
      }
      *, *::before, *::after {
        animation-duration: 0.01ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: 0.01ms !important;
      }
    }
  </style>
</head>
<body>
  <div class="app-shell">
    <!-- Desktop Left Sidebar Rail -->
    <aside class="sidebar" aria-label="Primary navigation">
      <a class="brand-lockup" href="#overview" data-nav-tab="funnel">
        ${brandMarkSvg}
        <span class="brand-wordmark">Cite<span>Dock</span></span>
      </a>

      <div class="site-card">
        <div id="sidebar-domain" class="site-domain">acme-docs.example.com</div>
        <div class="site-mode-row">
          <span class="status-inline">
            <span id="sidebar-mode-dot" class="dot dot-amber"></span>
            <span id="sidebar-mode-text">Demo data</span>
          </span>
        </div>
        <button id="sidebar-connect-btn" class="site-connect-link" type="button" data-jump-tab="mcp">
          Connect live data &rarr;
        </button>
      </div>

      <nav class="sidebar-nav" role="tablist" aria-label="CiteDock Views">
        <button class="nav-item active" role="tab" aria-selected="true" data-tab="funnel" type="button">
          <svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12" /></svg>
          <span>Overview</span>
        </button>
        <button class="nav-item" role="tab" aria-selected="false" data-tab="audit" type="button">
          <svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /><path d="M11 8v6" /><path d="M8 11h6" /></svg>
          <span>URL Audit</span>
        </button>
        <button class="nav-item" role="tab" aria-selected="false" data-tab="compare" type="button">
          <svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="7" height="16" rx="1.5" /><rect x="14" y="4" width="7" height="16" rx="1.5" /></svg>
          <span>Compare</span>
        </button>
        <button class="nav-item" role="tab" aria-selected="false" data-tab="mcp" type="button">
          <svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 17 10 11 4 5" /><line x1="12" y1="19" x2="20" y2="19" /></svg>
          <span>MCP &amp; Sync</span>
        </button>
      </nav>

      <div class="sidebar-footer">
        <div class="theme-seg" role="group" aria-label="Color theme">
          <button class="theme-opt active" type="button" data-set-theme="light">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41" /></svg>
            <span>Light</span>
          </button>
          <button class="theme-opt" type="button" data-set-theme="dark">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" /></svg>
            <span>Dark</span>
          </button>
        </div>
        <div class="sidebar-links">
          <div class="sidebar-links-group">
            <a href="/llms.txt">llms.txt</a>
            <a href="/api/health">Health</a>
          </div>
          <span>v0.1.0 &middot; MIT</span>
        </div>
      </div>
    </aside>

    <!-- Mobile Sticky Topbar & Horizontal Segmented Strip -->
    <header class="mobile-header">
      <div class="mobile-top">
        <a class="brand-lockup" href="#overview" data-nav-tab="funnel">
          ${brandMarkSvg}
          <span class="brand-wordmark">Cite<span>Dock</span></span>
        </a>
        <div class="mobile-right">
          <span class="mobile-site-status">
            <span id="mobile-mode-dot" class="dot dot-amber"></span>
            <span id="mobile-mode-text">Demo data</span>
          </span>
          <button id="mobile-theme-toggle" class="icon-btn" type="button" aria-label="Toggle color theme">
            <svg id="mobile-theme-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" /></svg>
          </button>
        </div>
      </div>
      <nav class="mobile-nav" role="tablist" aria-label="CiteDock Mobile Views">
        <button class="nav-item active" role="tab" aria-selected="true" data-tab="funnel" type="button">Overview</button>
        <button class="nav-item" role="tab" aria-selected="false" data-tab="audit" type="button">URL Audit</button>
        <button class="nav-item" role="tab" aria-selected="false" data-tab="compare" type="button">Compare</button>
        <button class="nav-item" role="tab" aria-selected="false" data-tab="mcp" type="button">MCP &amp; Sync</button>
      </nav>
    </header>

    <!-- Main Workspace Stage -->
    <main class="main-stage">
      <div class="main-inner">
        <div id="auth-bar" class="auth-bar" role="region" aria-label="Authentication required">
          <div><strong>Bearer token required.</strong> Enter your <code>AUTH_TOKEN</code> to unlock private D1 telemetry and live audit routes.</div>
          <div class="controls-row">
            <input id="auth-token-input" class="search-input" style="padding-left:11px;width:210px;" type="password" placeholder="Bearer token" />
            <button id="auth-token-save" class="btn btn-primary btn-sm" type="button">Unlock</button>
          </div>
        </div>

        <!-- VIEW 1: OVERVIEW (GEO FUNNEL & INSIGHTS) -->
        <section id="panel-funnel" class="tab-panel active" role="tabpanel">
          <div class="page-header">
            <div>
              <h1 class="page-title">GEO Funnel</h1>
              <p id="overview-subtitle" class="page-sub">acme-docs.example.com &middot; Last 28 days</p>
            </div>
            <div class="controls-row">
              <div class="seg-control" role="group" aria-label="Timeframe">
                <button class="seg-btn" type="button" data-days="7">7d</button>
                <button class="seg-btn active" type="button" data-days="28">28d</button>
                <button class="seg-btn" type="button" data-days="90">90d</button>
              </div>
              <button id="refresh-funnel-btn" class="icon-btn" type="button" title="Refresh telemetry" aria-label="Refresh telemetry">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36" /><polyline points="21 3 21 9 15 9" /></svg>
              </button>
            </div>
          </div>

          <div id="kpi-strip" class="kpi-grid">
            <div class="kpi-card"><div class="kpi-label">Organic clicks</div><div class="kpi-value">--</div><div class="kpi-sub">Loading telemetry...</div></div>
            <div class="kpi-card"><div class="kpi-label">Impressions &amp; CTR</div><div class="kpi-value">--</div><div class="kpi-sub">Loading telemetry...</div></div>
            <div class="kpi-card"><div class="kpi-label">AI crawler hits</div><div class="kpi-value">--</div><div class="kpi-sub">Loading telemetry...</div></div>
            <div class="kpi-card"><div class="kpi-label">Site GEO &amp; SEO</div><div class="kpi-value">--</div><div class="kpi-sub">Loading telemetry...</div></div>
          </div>

          <div class="surface chart-card section-gap">
            <div class="card-head">
              <div>
                <h2 class="card-title">Organic search &amp; AI crawler pulse</h2>
                <p id="chart-range-sub" class="card-sub">Daily clicks and 14-bot requests across the active window</p>
              </div>
              <div class="chart-legend" role="group" aria-label="Toggle chart series">
                <button id="toggle-series-clicks" class="legend-toggle" type="button" data-series="clicks" aria-pressed="true">
                  <span class="dot dot-cobalt"></span>
                  <span>Organic clicks</span>
                </button>
                <button id="toggle-series-ai" class="legend-toggle" type="button" data-series="ai" aria-pressed="true">
                  <span class="dot dot-teal"></span>
                  <span>AI crawler hits</span>
                </button>
              </div>
            </div>
            <div id="chart-stage" class="chart-stage">
              <div id="trend-chart" aria-label="Daily organic clicks and AI crawler hits chart"></div>
              <div id="chart-tooltip" class="chart-tooltip" role="status" aria-live="polite"></div>
            </div>
          </div>

          <div id="funnel-section" class="surface section-gap">
            <div class="table-toolbar">
              <div class="seg-control" role="tablist" aria-label="Funnel and insight filter">
                <button class="seg-btn active" role="tab" aria-selected="true" type="button" data-funnel-view="all">All pages <span id="cnt-all" class="seg-count">0</span></button>
                <button class="seg-btn" role="tab" aria-selected="false" type="button" data-funnel-view="blindspots">AI blind spots <span id="cnt-blindspots" class="seg-count">0</span></button>
                <button class="seg-btn" role="tab" aria-selected="false" type="button" data-funnel-view="quickwins">Quick wins <span id="cnt-quickwins" class="seg-count">0</span></button>
                <button class="seg-btn" role="tab" aria-selected="false" type="button" data-funnel-view="decay">Content decay <span id="cnt-decay" class="seg-count">0</span></button>
                <button class="seg-btn" role="tab" aria-selected="false" type="button" data-funnel-view="cannibal">Cannibalization <span id="cnt-cannibal" class="seg-count">0</span></button>
              </div>
              <label class="search-field">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
                <input id="funnel-filter-input" class="search-input" type="search" placeholder="Filter path or query..." aria-label="Filter pages or queries" />
              </label>
            </div>
            <div id="funnel-view-host" class="table-wrap">
              <div class="empty-state">Loading GEO funnel data...</div>
            </div>
          </div>

          <div class="surface section-gap">
            <div class="surface-pad" style="padding-bottom:14px;">
              <div class="card-head" style="margin-bottom:0;">
                <div>
                  <h2 class="card-title">14-bot AI crawler telemetry</h2>
                  <p class="card-sub">Traffic share and HTTP health grouped by search citation, live agents, and model training</p>
                </div>
                <div id="crawler-health-wrap" class="health-bar-wrap">Loading bot telemetry...</div>
              </div>
            </div>
            <div id="crawler-tiers-grid" class="tier-columns">
              <div class="tier-col">Loading bot tiers...</div>
            </div>
          </div>
        </section>

        <!-- VIEW 2: URL AUDIT (LIVE AUDIT & FIX KIT) -->
        <section id="panel-audit" class="tab-panel" role="tabpanel">
          <div class="page-header">
            <div>
              <h1 class="page-title">URL Audit</h1>
              <p class="page-sub">Deterministic zero-LLM inspection across GEO dimensions, 14 AI bots, llms.txt, and deployable Fix Kit artifacts</p>
            </div>
          </div>

          <form id="audit-form" class="command-bar">
            <svg class="command-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M3.6 9h16.8M3.6 15h16.8M12 3a14.5 14.5 0 0 1 0 18M12 3a14.5 14.5 0 0 0 0 18" /></svg>
            <input id="audit-url-input" class="command-input" type="url" required placeholder="https://example.com" value="https://example.com" aria-label="Target URL to audit" />
            <span class="command-divider" aria-hidden="true"></span>
            <span class="select-wrap">
              <select id="audit-purpose-select" class="custom-select" aria-label="Page purpose">
                <option value="auto">Auto-detect purpose</option>
                <option value="brand">Brand homepage</option>
                <option value="product">Product or service</option>
                <option value="article">Article or guide</option>
                <option value="tool">Interactive tool</option>
              </select>
              <svg class="select-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9" /></svg>
            </span>
            <button id="audit-submit-btn" class="btn btn-primary" type="submit">Audit URL</button>
          </form>
          <div id="audit-status" class="status-line">Enter any public http or https URL to inspect GEO and technical SEO readiness, crawler access, and copyable Fix Kit patches.</div>

          <div id="audit-results" style="display:none; margin-top:20px;">
            <div id="audit-scorecard" class="surface scorecard"></div>

            <div class="split-2 section-gap">
              <div class="surface surface-pad">
                <div class="card-head">
                  <div>
                    <h2 class="card-title">GEO dimensions</h2>
                    <p class="card-sub">Select any dimension to inspect findings and recommended fixes</p>
                  </div>
                </div>
                <div id="audit-dims"></div>
              </div>

              <div class="surface surface-pad">
                <div class="card-head">
                  <div>
                    <h2 class="card-title">Search snippet &amp; discovery</h2>
                    <p class="card-sub">Google SERP fit, OpenGraph coverage, and llms.txt lint</p>
                  </div>
                </div>
                <div id="audit-serp"></div>
                <div class="discovery-divider"></div>
                <div id="audit-llms-lint"></div>
              </div>
            </div>

            <div class="surface section-gap">
              <div class="surface-pad" style="padding-bottom:14px;">
                <div class="card-head" style="margin-bottom:0;">
                  <div>
                    <h2 class="card-title">AI crawler access matrix</h2>
                    <p class="card-sub">robots.txt and Content-Signal permissions across 14 tracked crawlers</p>
                  </div>
                  <span id="audit-policy-label" class="status-inline"></span>
                </div>
              </div>
              <div id="audit-bots-grid" class="tier-columns"></div>
            </div>

            <div class="section-gap">
              <div class="card-head" style="margin-bottom:12px;">
                <div>
                  <h2 class="card-title">Deployable Fix Kit</h2>
                  <p class="card-sub">Tailored files generated directly from this page audit</p>
                </div>
              </div>
              <div class="ide-frame">
                <div class="ide-topbar">
                  <div class="ide-left">
                    <span class="ide-dots" aria-hidden="true"><span></span><span></span><span></span></span>
                    <div id="fixkit-artifact-tabs" class="ide-tabs" role="tablist" aria-label="Fix Kit files">
                      <button class="ide-tab active" role="tab" aria-selected="true" type="button" data-artifact="llmsTxt">llms.txt</button>
                      <button class="ide-tab" role="tab" aria-selected="false" type="button" data-artifact="robotsTxt">robots.txt</button>
                      <button class="ide-tab" role="tab" aria-selected="false" type="button" data-artifact="jsonLd">schema.jsonld</button>
                      <button class="ide-tab" role="tab" aria-selected="false" type="button" data-artifact="metaHead">meta-head.html</button>
                    </div>
                  </div>
                  <div class="ide-actions">
                    <button id="copy-fixkit-btn" class="ide-btn" type="button">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
                      <span>Copy</span>
                    </button>
                    <button id="download-fixkit-btn" class="ide-btn" type="button">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
                      <span>Download</span>
                    </button>
                  </div>
                </div>
                <div class="ide-subbar">
                  <span id="fixkit-summary">Select a file tab to inspect generated patch output.</span>
                  <div id="robots-preset-toggle" class="ide-seg" style="display:none;" role="group" aria-label="robots.txt policy preset">
                    <button class="ide-seg-btn active" type="button" data-preset="search_only">Search only</button>
                    <button class="ide-seg-btn" type="button" data-preset="allow_all">Allow all</button>
                  </div>
                </div>
                <div class="ide-code-scroll">
                  <div class="ide-code-grid">
                    <div id="fixkit-gutter" class="ide-gutter" aria-hidden="true"></div>
                    <pre id="fixkit-code" class="ide-code-body"></pre>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- VIEW 3: COMPARE (COMPETITOR BATTLECARD) -->
        <section id="panel-compare" class="tab-panel" role="tabpanel">
          <div class="page-header">
            <div>
              <h1 class="page-title">Compare</h1>
              <p class="page-sub">Side-by-side GEO, technical SEO, AI crawler policy, and quickest overtake opportunities</p>
            </div>
          </div>

          <form id="compare-form" class="command-bar">
            <input id="compare-your-url" class="command-input" type="url" required placeholder="Your URL (https://yoursite.com)" aria-label="Your site URL" />
            <span class="vs-divider" aria-hidden="true">vs</span>
            <input id="compare-comp-url" class="command-input" type="url" required placeholder="Competitor URL (https://competitor.com)" aria-label="Competitor site URL" />
            <button id="compare-submit-btn" class="btn btn-primary" type="submit">Compare sites</button>
          </form>
          <div id="compare-status" class="status-line">Compare two public URLs across all 5 GEO dimensions, 14 AI crawlers, entity schema, and top 3 overtake actions.</div>

          <div id="compare-results" style="display:none; margin-top:20px;">
            <div id="compare-summary" class="kpi-grid"></div>

            <div class="split-2 section-gap">
              <div class="surface surface-pad">
                <div class="card-head">
                  <div>
                    <h2 class="card-title">GEO dimension deltas</h2>
                    <p class="card-sub">Cobalt right indicates your lead &middot; Rose left indicates competitor lead</p>
                  </div>
                </div>
                <div id="compare-dims"></div>
              </div>

              <div class="surface surface-pad">
                <div class="card-head">
                  <div>
                    <h2 class="card-title">Top 3 quickest overtake moves</h2>
                    <p class="card-sub">Ranked by expected score lift and implementation effort</p>
                  </div>
                </div>
                <div id="compare-overtake"></div>
              </div>
            </div>

            <div class="surface section-gap">
              <div class="surface-pad" style="padding-bottom:14px;">
                <div class="card-head" style="margin-bottom:0;">
                  <div>
                    <h2 class="card-title">Signal comparison matrix</h2>
                    <p class="card-sub">Head-to-head breakdown across crawlers, llms.txt, schema, and entity trust</p>
                  </div>
                </div>
              </div>
              <div class="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Signal</th>
                      <th>Your site</th>
                      <th>Competitor</th>
                      <th>Advantage</th>
                    </tr>
                  </thead>
                  <tbody id="compare-matrix-tbody"></tbody>
                </table>
              </div>
            </div>
          </div>
        </section>

        <!-- VIEW 4: MCP & SYNC -->
        <section id="panel-mcp" class="tab-panel" role="tabpanel">
          <div class="page-header">
            <div>
              <h1 class="page-title">MCP &amp; Sync</h1>
              <p class="page-sub">Connect AI assistants to the remote /mcp endpoint and monitor D1 connector ingestion</p>
            </div>
          </div>

          <div class="split-2">
            <div class="surface surface-pad">
              <div class="card-head">
                <div>
                  <h2 class="card-title">Connect your AI assistant</h2>
                  <p class="card-sub">Streamable HTTP MCP server at <code>/mcp</code></p>
                </div>
              </div>

              <div class="controls-row" style="margin-bottom:12px;">
                <div id="mcp-client-tabs" class="seg-control" role="tablist" aria-label="MCP client">
                  <button class="seg-btn active" role="tab" aria-selected="true" type="button" data-client="claude-desktop">Claude Desktop</button>
                  <button class="seg-btn" role="tab" aria-selected="false" type="button" data-client="claude-code">Claude Code</button>
                  <button class="seg-btn" role="tab" aria-selected="false" type="button" data-client="cursor">Cursor</button>
                  <button class="seg-btn" role="tab" aria-selected="false" type="button" data-client="antigravity">Antigravity</button>
                </div>
              </div>

              <div class="ide-frame">
                <div class="ide-topbar" style="min-height:38px;">
                  <span id="mcp-filename" style="font-family:var(--font-mono);font-size:12px;color:#94A3B8;">claude_desktop_config.json</span>
                  <div class="ide-actions">
                    <button id="copy-mcp-config-btn" class="ide-btn" type="button">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
                      <span>Copy</span>
                    </button>
                  </div>
                </div>
                <div class="ide-code-scroll" style="max-height:240px;">
                  <pre id="mcp-config-code" class="ide-code-body"></pre>
                </div>
              </div>

              <div class="mcp-test-bar">
                <button id="test-mcp-btn" class="btn btn-sm" type="button">Test /mcp endpoint</button>
                <span id="mcp-test-result" class="status-inline">Ready to verify JSON-RPC tools/list</span>
              </div>
            </div>

            <div class="surface surface-pad">
              <div class="card-head">
                <div>
                  <h2 class="card-title">Data connectors &amp; sync</h2>
                  <p class="card-sub">Daily cron runs at 03:00 UTC into Cloudflare D1</p>
                </div>
              </div>

              <div id="connector-status-list">Loading connector status...</div>

              <div class="controls-row" style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border);">
                <button id="sync-incremental-btn" class="btn btn-primary btn-sm" type="button">Run sync</button>
                <button id="sync-backfill-btn" class="btn btn-sm" type="button">Backfill 16 months</button>
              </div>
              <div id="sync-action-status" class="status-line"></div>
            </div>
          </div>

          <div class="surface section-gap">
            <div class="surface-pad" style="padding-bottom:14px;">
              <div class="card-head" style="margin-bottom:0;">
                <div>
                  <h2 class="card-title">Recent sync runs</h2>
                  <p class="card-sub">Connector ingestion audit trail recorded in D1</p>
                </div>
              </div>
            </div>
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Source</th>
                    <th>Status</th>
                    <th class="num">Rows</th>
                    <th>Started</th>
                    <th>Finished</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody id="sync-runs-tbody">
                  <tr><td colspan="6" class="empty-state">Loading sync history...</td></tr>
                </tbody>
              </table>
            </div>
          </div>

          <details class="surface details-card section-gap" open>
            <summary>
              <div>
                <h2 class="card-title">Exposed MCP tools (8)</h2>
                <p class="card-sub">POST /mcp &middot; JSON-RPC 2.0 &middot; 4 live audit tools and 4 D1 telemetry tools</p>
              </div>
              <svg class="summary-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6" /></svg>
            </summary>
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Tool name</th>
                    <th>Scope</th>
                    <th>Description</th>
                  </tr>
                </thead>
                <tbody>${toolRowsHtml}</tbody>
              </table>
            </div>
          </details>
        </section>

        <footer class="footer-meta">
          <span>CiteDock v0.1.0 &middot; MIT open source &middot; Zero-LLM SEO &amp; GEO telemetry</span>
          <span>Worker URL: <code>${safeAppUrl}</code> &middot; <a href="/llms.txt">/llms.txt</a> &middot; <a href="/llms-full.txt">/llms-full.txt</a></span>
        </footer>
      </div>
    </main>
  </div>

  <script>
    (function () {
      var state = {
        days: 28,
        activeTab: "funnel",
        funnelView: "all",
        filterQuery: "",
        showClicks: true,
        showAi: true,
        overview: null,
        funnel: null,
        insights: null,
        crawlers: null,
        auditReport: null,
        fixKitArtifact: "llmsTxt",
        robotsPreset: "search_only",
        mcpClient: "claude-desktop",
        authRequired: ${options.authRequired ? "true" : "false"}
      };

      function getToken() {
        try { return sessionStorage.getItem("citedock_auth_token") || ""; }
        catch (e) { return ""; }
      }

      function setToken(token) {
        try {
          if (token) sessionStorage.setItem("citedock_auth_token", token);
          else sessionStorage.removeItem("citedock_auth_token");
        } catch (e) {}
      }

      function escHtml(str) {
        return String(str == null ? "" : str)
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;")
          .replace(/'/g, "&#39;");
      }

      function fmtNum(n) {
        if (n == null || !isFinite(Number(n))) return "--";
        return Number(n).toLocaleString("en-US");
      }

      function fmtCompact(n) {
        if (n == null || !isFinite(Number(n))) return "--";
        var v = Number(n);
        if (v >= 1000000) return (v / 1000000).toFixed(1).replace(/\\.0$/, "") + "M";
        if (v >= 1000) return (v / 1000).toFixed(1).replace(/\\.0$/, "") + "k";
        return String(Math.round(v));
      }

      function fmtPct(ratio) {
        if (ratio == null || !isFinite(Number(ratio))) return "--";
        return (Number(ratio) * 100).toFixed(1) + "%";
      }

      function fmtShortDate(iso) {
        if (!iso) return "";
        var parts = String(iso).slice(0, 10).split("-");
        if (parts.length !== 3) return iso;
        var months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
        var m = months[Number(parts[1]) - 1] || parts[1];
        return m + " " + Number(parts[2]);
      }

      function fmtFullDate(iso) {
        if (!iso) return "";
        var parts = String(iso).slice(0, 10).split("-");
        if (parts.length !== 3) return iso;
        var months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
        var m = months[Number(parts[1]) - 1] || parts[1];
        return m + " " + Number(parts[2]) + ", " + parts[0];
      }

      function fmtStatusLabel(raw) {
        if (!raw) return "--";
        var text = String(raw).replace(/_/g, " ");
        return text.charAt(0).toUpperCase() + text.slice(1);
      }

      function fmtTimestamp(iso) {
        if (!iso) return "--";
        var s = String(iso);
        if (s.length >= 16) return s.slice(0, 10) + " " + s.slice(11, 16) + " UTC";
        return s;
      }

      function scoreDotClass(score) {
        if (score == null) return "dot-muted";
        if (score >= 80) return "dot-emerald";
        if (score >= 65) return "dot-amber";
        return "dot-rose";
      }

      function scoreColorVar(score) {
        if (score >= 80) return "var(--emerald)";
        if (score >= 65) return "var(--cobalt)";
        if (score >= 50) return "var(--amber)";
        return "var(--rose)";
      }

      function scoreInline(score, grade) {
        if (score == null) return '<span class="cell-muted">--</span>';
        return '<span class="score-inline"><span class="dot ' + scoreDotClass(score) + '"></span>' +
          Math.round(score) + ' <span class="score-grade">' + escHtml(grade || "") + '</span></span>';
      }

      function llmsStatusHtml(status) {
        if (status === "valid") return '<span class="status-inline"><span class="dot dot-emerald"></span>Valid</span>';
        if (status === "partial") return '<span class="status-inline"><span class="dot dot-amber"></span>Partial</span>';
        if (status === "missing") return '<span class="status-inline"><span class="dot dot-rose"></span>Missing</span>';
        if (status === "invalid_html") return '<span class="status-inline"><span class="dot dot-rose"></span>Invalid HTML</span>';
        return '<span class="status-inline"><span class="dot dot-muted"></span>Unaudited</span>';
      }

      function applyTheme(theme) {
        var isDark = theme === "dark";
        if (isDark) document.documentElement.setAttribute("data-theme", "dark");
        else document.documentElement.removeAttribute("data-theme");
        try { localStorage.setItem("citedock_theme", isDark ? "dark" : "light"); } catch (e) {}

        var opts = document.querySelectorAll("[data-set-theme]");
        for (var i = 0; i < opts.length; i++) {
          opts[i].classList.toggle("active", opts[i].getAttribute("data-set-theme") === (isDark ? "dark" : "light"));
        }
        var mobileIcon = document.getElementById("mobile-theme-icon");
        if (mobileIcon) {
          mobileIcon.innerHTML = isDark
            ? '<circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41" />'
            : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />';
        }
        if (state.overview && state.overview.dailyTrend) {
          renderTrendChart(state.overview.dailyTrend);
        }
      }

      function apiFetch(path, init) {
        var opts = Object.assign({}, init || {});
        var headers = Object.assign({}, opts.headers || {});
        var token = getToken();
        if (token) headers["Authorization"] = "Bearer " + token;
        opts.headers = headers;
        return fetch(path, opts).then(function (res) {
          if (res.status === 401) {
            document.getElementById("auth-bar").classList.add("visible");
          }
          return res.json().then(function (data) {
            if (!res.ok) {
              throw new Error((data && data.error) || ("HTTP " + res.status));
            }
            return data;
          });
        });
      }

      function switchTab(tabId) {
        state.activeTab = tabId;
        var navBtns = document.querySelectorAll("[data-tab]");
        for (var i = 0; i < navBtns.length; i++) {
          var isMatch = navBtns[i].getAttribute("data-tab") === tabId;
          navBtns[i].classList.toggle("active", isMatch);
          navBtns[i].setAttribute("aria-selected", isMatch ? "true" : "false");
        }
        var panels = document.querySelectorAll(".tab-panel");
        for (var j = 0; j < panels.length; j++) {
          panels[j].classList.toggle("active", panels[j].id === "panel-" + tabId);
        }
        if (tabId === "mcp") {
          renderMcpConfig();
          loadSyncStatus();
        }
      }

      function smoothPath(pts) {
        if (!pts.length) return "";
        if (pts.length === 1) return "M " + pts[0].x.toFixed(1) + " " + pts[0].y.toFixed(1);
        var d = "M " + pts[0].x.toFixed(1) + " " + pts[0].y.toFixed(1);
        for (var i = 0; i < pts.length - 1; i++) {
          var p0 = pts[i > 0 ? i - 1 : i];
          var p1 = pts[i];
          var p2 = pts[i + 1];
          var p3 = pts[i + 2 < pts.length ? i + 2 : i + 1];
          var cp1x = p1.x + (p2.x - p0.x) / 6;
          var cp1y = p1.y + (p2.y - p0.y) / 6;
          var cp2x = p2.x - (p3.x - p1.x) / 6;
          var cp2y = p2.y - (p3.y - p1.y) / 6;
          d += " C " + cp1x.toFixed(1) + " " + cp1y.toFixed(1) + ", " +
            cp2x.toFixed(1) + " " + cp2y.toFixed(1) + ", " +
            p2.x.toFixed(1) + " " + p2.y.toFixed(1);
        }
        return d;
      }

      function buildSparklineSvg(points) {
        if (!points || points.length < 2) return "";
        var slice = points.slice(-14);
        var maxV = 1;
        var minV = Infinity;
        for (var i = 0; i < slice.length; i++) {
          if (slice[i].clicks > maxV) maxV = slice[i].clicks;
          if (slice[i].clicks < minV) minV = slice[i].clicks;
        }
        var span = Math.max(1, maxV - minV);
        var w = 78;
        var h = 28;
        var coords = [];
        for (var k = 0; k < slice.length; k++) {
          var x = (k / (slice.length - 1)) * (w - 4) + 2;
          var y = h - 4 - ((slice[k].clicks - minV) / span) * (h - 8);
          coords.push({ x: x, y: y });
        }
        var lineD = smoothPath(coords);
        var areaD = lineD + " L " + coords[coords.length - 1].x.toFixed(1) + " " + h +
          " L " + coords[0].x.toFixed(1) + " " + h + " Z";
        return '<svg class="kpi-spark" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true">' +
          '<defs><linearGradient id="sparkFill" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0%" stop-color="var(--cobalt)" stop-opacity="0.22" />' +
            '<stop offset="100%" stop-color="var(--cobalt)" stop-opacity="0" />' +
          '</linearGradient></defs>' +
          '<path d="' + areaD + '" fill="url(#sparkFill)" />' +
          '<path d="' + lineD + '" fill="none" stroke="var(--cobalt)" stroke-width="1.8" stroke-linecap="round" />' +
        '</svg>';
      }

      function niceCeil(val) {
        if (!val || val <= 4) return 4;
        var exp = Math.pow(10, Math.floor(Math.log10(val)));
        var frac = val / exp;
        var nice = frac <= 1 ? 1 : frac <= 1.2 ? 1.2 : frac <= 1.6 ? 1.6 : frac <= 2 ? 2 : frac <= 2.4 ? 2.4 : frac <= 3 ? 3 : frac <= 4 ? 4 : frac <= 5 ? 5 : frac <= 6 ? 6 : frac <= 8 ? 8 : 10;
        return Math.ceil((nice * exp) / 4) * 4;
      }

      function renderTrendChart(points) {
        var host = document.getElementById("trend-chart");
        var tooltip = document.getElementById("chart-tooltip");
        tooltip.classList.remove("visible");

        if (!points || points.length === 0) {
          host.innerHTML = '<div class="empty-state">No daily series recorded yet.</div>';
          return;
        }

        var slice = points.slice(-Math.min(points.length, 90));
        var maxClicks = 1;
        var maxAi = 1;
        for (var i = 0; i < slice.length; i++) {
          if (slice[i].clicks > maxClicks) maxClicks = slice[i].clicks;
          if (slice[i].aiHits > maxAi) maxAi = slice[i].aiHits;
        }
        var niceMaxClicks = niceCeil(maxClicks * 1.12);
        var niceMaxAi = niceCeil(maxAi * 1.32);

        var stageEl = document.getElementById("chart-stage");
        var measuredW = stageEl && stageEl.clientWidth ? Math.round(stageEl.clientWidth) : 920;
        var W = Math.max(300, measuredW);
        var compact = W < 520;
        var H = compact ? 204 : 236;
        var padL = compact ? 34 : 44;
        var padR = compact ? 36 : 44;
        var padT = 16;
        var padB = 28;
        var plotW = Math.max(100, W - padL - padR);
        var plotH = H - padT - padB;
        var baseY = padT + plotH;

        var clickPts = [];
        var aiPts = [];
        for (var k = 0; k < slice.length; k++) {
          var x = slice.length === 1 ? padL + plotW / 2 : padL + (k / (slice.length - 1)) * plotW;
          var cy = baseY - (slice[k].clicks / niceMaxClicks) * plotH;
          var ay = baseY - (slice[k].aiHits / niceMaxAi) * plotH;
          clickPts.push({ x: x, y: cy });
          aiPts.push({ x: x, y: ay });
        }

        var gridLines = [];
        var leftLabels = [];
        var rightLabels = [];
        var steps = 4;
        for (var s = 0; s <= steps; s++) {
          var ratio = s / steps;
          var gy = baseY - ratio * plotH;
          gridLines.push(
            '<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + gy.toFixed(1) + '" stroke="var(--chart-grid)" stroke-width="1"' + (s > 0 ? ' stroke-dasharray="3 4"' : '') + ' />'
          );
          if (state.showClicks) {
            leftLabels.push(
              '<text x="' + (padL - 8) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" font-size="11" fill="var(--chart-axis)" font-family="var(--font-mono)">' +
              escHtml(fmtCompact(niceMaxClicks * ratio)) + '</text>'
            );
          }
          if (state.showAi) {
            rightLabels.push(
              '<text x="' + (W - padR + 8) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="start" font-size="11" fill="var(--chart-axis)" font-family="var(--font-mono)">' +
              escHtml(fmtCompact(niceMaxAi * ratio)) + '</text>'
            );
          }
        }

        var xTickCount = Math.min(compact ? 3 : 5, slice.length);
        var xLabels = [];
        for (var t = 0; t < xTickCount; t++) {
          var idx = xTickCount === 1 ? 0 : Math.round((t / (xTickCount - 1)) * (slice.length - 1));
          var tx = clickPts[idx].x;
          var anchor = t === 0 ? "start" : t === xTickCount - 1 ? "end" : "middle";
          xLabels.push(
            '<text x="' + tx.toFixed(1) + '" y="' + (H - 6) + '" text-anchor="' + anchor + '" font-size="11" fill="var(--chart-axis)" font-family="var(--font-mono)">' +
            escHtml(fmtShortDate(slice[idx].date)) + '</text>'
          );
        }

        var clickLine = smoothPath(clickPts);
        var clickArea = clickLine + " L " + clickPts[clickPts.length - 1].x.toFixed(1) + " " + baseY +
          " L " + clickPts[0].x.toFixed(1) + " " + baseY + " Z";

        var aiLine = smoothPath(aiPts);
        var aiArea = aiLine + " L " + aiPts[aiPts.length - 1].x.toFixed(1) + " " + baseY +
          " L " + aiPts[0].x.toFixed(1) + " " + baseY + " Z";

        var seriesMarkup = "";
        if (state.showAi) {
          seriesMarkup +=
            '<path d="' + aiArea + '" fill="url(#gradAi)" />' +
            '<path d="' + aiLine + '" fill="none" stroke="var(--teal)" stroke-width="2.1" stroke-linecap="round" />';
        }
        if (state.showClicks) {
          seriesMarkup +=
            '<path d="' + clickArea + '" fill="url(#gradClicks)" />' +
            '<path d="' + clickLine + '" fill="none" stroke="var(--cobalt)" stroke-width="2.2" stroke-linecap="round" />';
        }

        document.getElementById("chart-range-sub").textContent =
          fmtFullDate(slice[0].date) + " to " + fmtFullDate(slice[slice.length - 1].date) +
          " · Peak clicks " + fmtNum(maxClicks) + " · Peak AI hits " + fmtNum(maxAi);

        host.innerHTML =
          '<svg id="trend-svg" class="chart-svg" style="height:' + H + 'px;" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Organic clicks and AI crawler hits over time">' +
            '<defs>' +
              '<linearGradient id="gradClicks" x1="0" y1="0" x2="0" y2="1">' +
                '<stop offset="0%" stop-color="var(--cobalt)" stop-opacity="0.18" />' +
                '<stop offset="100%" stop-color="var(--cobalt)" stop-opacity="0.0" />' +
              '</linearGradient>' +
              '<linearGradient id="gradAi" x1="0" y1="0" x2="0" y2="1">' +
                '<stop offset="0%" stop-color="var(--teal)" stop-opacity="0.16" />' +
                '<stop offset="100%" stop-color="var(--teal)" stop-opacity="0.0" />' +
              '</linearGradient>' +
            '</defs>' +
            gridLines.join("") +
            leftLabels.join("") +
            rightLabels.join("") +
            xLabels.join("") +
            seriesMarkup +
            '<line id="chart-xhair" x1="0" y1="' + padT + '" x2="0" y2="' + baseY + '" stroke="var(--chart-crosshair)" stroke-width="1" stroke-dasharray="3 3" style="display:none;" />' +
            '<circle id="chart-dot-ai" r="4.5" fill="var(--bg-surface)" stroke="var(--teal)" stroke-width="2.5" style="display:none;" />' +
            '<circle id="chart-dot-clicks" r="4.5" fill="var(--bg-surface)" stroke="var(--cobalt)" stroke-width="2.5" style="display:none;" />' +
            '<rect id="chart-hit" x="' + padL + '" y="' + padT + '" width="' + plotW + '" height="' + plotH + '" fill="transparent" style="cursor:crosshair;" />' +
          '</svg>';

        var hit = document.getElementById("chart-hit");
        var xhair = document.getElementById("chart-xhair");
        var dotC = document.getElementById("chart-dot-clicks");
        var dotA = document.getElementById("chart-dot-ai");
        var stage = document.getElementById("chart-stage");

        function updateHover(clientX) {
          var rect = stage.getBoundingClientRect();
          if (!rect.width) return;
          var relX = ((clientX - rect.left) / rect.width) * W;
          var clamped = Math.max(padL, Math.min(W - padR, relX));
          var ratio = (clamped - padL) / plotW;
          var idx = slice.length === 1 ? 0 : Math.round(ratio * (slice.length - 1));
          idx = Math.max(0, Math.min(slice.length - 1, idx));
          var pt = slice[idx];
          var cp = clickPts[idx];
          var ap = aiPts[idx];

          xhair.setAttribute("x1", cp.x.toFixed(1));
          xhair.setAttribute("x2", cp.x.toFixed(1));
          xhair.style.display = "block";

          if (state.showClicks) {
            dotC.setAttribute("cx", cp.x.toFixed(1));
            dotC.setAttribute("cy", cp.y.toFixed(1));
            dotC.style.display = "block";
          } else {
            dotC.style.display = "none";
          }
          if (state.showAi) {
            dotA.setAttribute("cx", ap.x.toFixed(1));
            dotA.setAttribute("cy", ap.y.toFixed(1));
            dotA.style.display = "block";
          } else {
            dotA.style.display = "none";
          }

          var aiRatio = pt.clicks > 0 ? (pt.aiHits / pt.clicks).toFixed(2) + "x" : "--";
          tooltip.innerHTML =
            '<div class="tt-date">' + escHtml(fmtFullDate(pt.date)) + '</div>' +
            '<div class="tt-row"><span class="status-inline"><span class="dot dot-cobalt"></span>Organic clicks</span><strong>' + fmtNum(pt.clicks) + '</strong></div>' +
            '<div class="tt-row"><span class="status-inline"><span class="dot dot-teal"></span>AI crawler hits</span><strong>' + fmtNum(pt.aiHits) + '</strong></div>' +
            '<div class="tt-divider"></div>' +
            '<div class="tt-row"><span>AI-to-click ratio</span><strong>' + escHtml(aiRatio) + '</strong></div>';

          var pxX = (cp.x / W) * rect.width;
          var ttW = 204;
          var leftPos = pxX + 16;
          if (leftPos + ttW > rect.width - 8) {
            leftPos = Math.max(8, pxX - ttW - 16);
          }
          tooltip.style.left = leftPos.toFixed(0) + "px";
          tooltip.classList.add("visible");
        }

        function hideHover() {
          xhair.style.display = "none";
          dotC.style.display = "none";
          dotA.style.display = "none";
          tooltip.classList.remove("visible");
        }

        hit.addEventListener("mousemove", function (ev) { updateHover(ev.clientX); });
        hit.addEventListener("mouseleave", hideHover);
        hit.addEventListener("touchmove", function (ev) {
          if (ev.touches && ev.touches[0]) updateHover(ev.touches[0].clientX);
        }, { passive: true });
        hit.addEventListener("touchend", hideHover);
      }

      function renderOverview(overview) {
        state.overview = overview;
        var isDemo = Boolean(overview.demoMode);
        document.getElementById("sidebar-domain").textContent = overview.domain;
        document.getElementById("sidebar-mode-dot").className = "dot " + (isDemo ? "dot-amber" : "dot-emerald");
        document.getElementById("sidebar-mode-text").textContent = isDemo ? "Demo data" : "Live D1";
        document.getElementById("sidebar-connect-btn").style.display = isDemo ? "inline-flex" : "none";
        document.getElementById("mobile-mode-dot").className = "dot " + (isDemo ? "dot-amber" : "dot-emerald");
        document.getElementById("mobile-mode-text").textContent = isDemo ? "Demo data" : "Live D1";
        document.getElementById("overview-subtitle").textContent =
          overview.domain + " · Last " + overview.days + " days" + (isDemo ? " · Sample dataset" : " · Cloudflare D1");

        var k = overview.kpis;
        var totalAi = Math.max(1, k.aiHitsTotal || 0);
        var pSearch = ((k.aiSearchHits / totalAi) * 100).toFixed(1);
        var pAgent = ((k.aiAgentHits / totalAi) * 100).toFixed(1);
        var pTrain = Math.max(0, 100 - Number(pSearch) - Number(pAgent)).toFixed(1);

        var blindSpotAction = k.blindSpotCount > 0
          ? '<button class="kpi-action-link" type="button" id="kpi-jump-blindspots"><span class="dot dot-amber"></span>' +
              k.blindSpotCount + ' AI blind ' + (k.blindSpotCount === 1 ? 'spot' : 'spots') + ' &rarr;</button>'
          : '<span class="status-inline"><span class="dot dot-emerald"></span>0 AI blind spots</span>';

        document.getElementById("kpi-strip").innerHTML =
          '<div class="kpi-card">' +
            '<div class="kpi-label">Organic clicks</div>' +
            '<div class="kpi-main-row">' +
              '<div class="kpi-value">' + fmtNum(k.clicks) + '</div>' +
              buildSparklineSvg(overview.dailyTrend) +
            '</div>' +
            '<div class="kpi-sub">GSC ' + fmtNum(k.gscClicks) + ' &middot; Bing ' + fmtNum(k.bingClicks) + '</div>' +
          '</div>' +
          '<div class="kpi-card">' +
            '<div class="kpi-label">Impressions &amp; CTR</div>' +
            '<div class="kpi-value">' + fmtNum(k.impressions) + '</div>' +
            '<div class="kpi-sub">CTR ' + fmtPct(k.ctr) + ' &middot; Avg pos ' + (k.avgPosition ? Number(k.avgPosition).toFixed(1) : "--") + '</div>' +
          '</div>' +
          '<div class="kpi-card">' +
            '<div class="kpi-label">AI crawler hits</div>' +
            '<div class="kpi-value">' + fmtNum(k.aiHitsTotal) + '</div>' +
            '<div class="micro-bar" title="Search / Agent / Training distribution">' +
              '<div class="micro-bar-seg" style="width:' + pSearch + '%;background:var(--cobalt);"></div>' +
              '<div class="micro-bar-seg" style="width:' + pAgent + '%;background:var(--teal);"></div>' +
              '<div class="micro-bar-seg" style="width:' + pTrain + '%;background:var(--slate-bar);"></div>' +
            '</div>' +
            '<div class="kpi-sub">Search ' + fmtCompact(k.aiSearchHits) + ' &middot; Agent ' + fmtCompact(k.aiAgentHits) + ' &middot; Train ' + fmtCompact(k.aiTrainingHits) + '</div>' +
          '</div>' +
          '<div class="kpi-card">' +
            '<div class="kpi-label">Site GEO &amp; SEO</div>' +
            '<div class="kpi-value">' + (k.avgGeoScore != null ? Math.round(k.avgGeoScore) : "--") +
              '<span class="kpi-slash"> / ' + (k.avgSeoScore != null ? Math.round(k.avgSeoScore) : "--") + '</span></div>' +
            '<div class="kpi-sub">' + blindSpotAction + '</div>' +
          '</div>';

        renderTrendChart(overview.dailyTrend);
      }

      function setFunnelView(viewId) {
        state.funnelView = viewId;
        var btns = document.querySelectorAll("[data-funnel-view]");
        for (var i = 0; i < btns.length; i++) {
          var active = btns[i].getAttribute("data-funnel-view") === viewId;
          btns[i].classList.toggle("active", active);
          btns[i].setAttribute("aria-selected", active ? "true" : "false");
        }
        renderFunnelView();
      }

      function renderFunnelView() {
        var host = document.getElementById("funnel-view-host");
        var q = state.filterQuery.trim().toLowerCase();

        var funnelRows = (state.funnel && state.funnel.rows) || [];
        var ins = state.insights || { aiBlindSpots: [], quickWins: [], contentDecay: [], cannibalization: [] };

        document.getElementById("cnt-all").textContent = String(funnelRows.length);
        document.getElementById("cnt-blindspots").textContent = String(ins.aiBlindSpots.length);
        document.getElementById("cnt-quickwins").textContent = String(ins.quickWins.length);
        document.getElementById("cnt-decay").textContent = String(ins.contentDecay.length);
        document.getElementById("cnt-cannibal").textContent = String(ins.cannibalization.length);

        if (state.funnelView === "all") {
          var filtered = funnelRows.filter(function (r) {
            return !q || r.path.toLowerCase().indexOf(q) !== -1 || r.pageUrl.toLowerCase().indexOf(q) !== -1;
          });
          if (!filtered.length) {
            host.innerHTML = '<div class="empty-state">No pages match the current filter.</div>';
            return;
          }
          var rowsHtml = filtered.map(function (r) {
            var tot = Math.max(1, r.aiHitsTotal || 0);
            var sW = ((r.aiHitsSearch / tot) * 100).toFixed(1);
            var aW = ((r.aiHitsAgent / tot) * 100).toFixed(1);
            var tW = Math.max(0, 100 - Number(sW) - Number(aW)).toFixed(1);
            var reason = r.blindSpotReason
              ? '<span class="cell-sub cell-sub-warn">' + escHtml(r.blindSpotReason) + '</span>'
              : "";
            return (
              '<tr' + (r.blindSpot ? ' class="row-blindspot"' : '') + '>' +
                '<td class="path-cell"><span class="path-mono">' + escHtml(r.path) + '</span>' + reason + '</td>' +
                '<td class="num">' +
                  '<strong>' + fmtNum(r.aiHitsTotal) + '</strong>' +
                  '<div class="ai-mini-bar" title="Search ' + r.aiHitsSearch + ' · Agent ' + r.aiHitsAgent + ' · Training ' + r.aiHitsTraining + '">' +
                    '<div style="width:' + sW + '%;background:var(--cobalt);"></div>' +
                    '<div style="width:' + aW + '%;background:var(--teal);"></div>' +
                    '<div style="width:' + tW + '%;background:var(--slate-bar);"></div>' +
                  '</div>' +
                  '<span class="cell-sub">' + fmtCompact(r.aiHitsSearch) + ' / ' + fmtCompact(r.aiHitsAgent) + ' / ' + fmtCompact(r.aiHitsTraining) + '</span>' +
                '</td>' +
                '<td class="num">' + scoreInline(r.geoScore, r.geoGrade) + '</td>' +
                '<td class="num">' + scoreInline(r.seoScore, r.seoGrade) + '</td>' +
                '<td>' + llmsStatusHtml(r.llmsTxtStatus) + '</td>' +
                '<td class="num"><strong>' + fmtNum(r.clicks) + '</strong><span class="cell-sub">' + fmtCompact(r.impressions) + ' imp &middot; ' + fmtPct(r.ctr) + '</span></td>' +
                '<td class="num">' + (r.avgPosition ? r.avgPosition.toFixed(1) : "--") + '</td>' +
                '<td class="num"><button class="btn btn-ghost" type="button" data-audit-url="' + escHtml(r.pageUrl) + '">Inspect</button></td>' +
              '</tr>'
            );
          }).join("");
          host.innerHTML =
            '<table><thead><tr>' +
              '<th>Page</th><th class="num">AI hits (S / A / T)</th><th class="num">GEO</th><th class="num">SEO</th>' +
              '<th>llms.txt</th><th class="num">Clicks</th><th class="num">Avg pos</th><th class="num">Action</th>' +
            '</tr></thead><tbody>' + rowsHtml + '</tbody></table>';
          return;
        }

        if (state.funnelView === "blindspots") {
          var items = ins.aiBlindSpots.filter(function (b) {
            return !q || b.path.toLowerCase().indexOf(q) !== -1 || b.reasons.join(" ").toLowerCase().indexOf(q) !== -1;
          });
          if (!items.length) {
            host.innerHTML = '<div class="empty-state">No AI crawler blind spots match this filter.</div>';
            return;
          }
          host.innerHTML =
            '<table><thead><tr><th>Page</th><th>Severity</th><th class="num">AI hits</th><th class="num">GEO</th><th>Diagnosis &amp; next step</th><th class="num">Action</th></tr></thead><tbody>' +
            items.map(function (b) {
              var sevDot = b.severity === "high" ? "dot-rose" : "dot-amber";
              var sevTxt = b.severity === "high" ? "High" : "Medium";
              return (
                '<tr class="row-blindspot">' +
                  '<td class="path-cell"><span class="path-mono">' + escHtml(b.path) + '</span></td>' +
                  '<td><span class="status-inline"><span class="dot ' + sevDot + '"></span>' + sevTxt + '</span></td>' +
                  '<td class="num"><strong>' + fmtNum(b.aiHits) + '</strong></td>' +
                  '<td class="num">' + scoreInline(b.geoScore, "") + '</td>' +
                  '<td class="cell-muted">' + escHtml(b.reasons.join(" · ")) + '. ' + escHtml(b.recommendedAction) + '</td>' +
                  '<td class="num"><button class="btn btn-ghost" type="button" data-audit-url="' + escHtml(b.pageUrl) + '">Inspect</button></td>' +
                '</tr>'
              );
            }).join("") +
            '</tbody></table>';
          return;
        }

        if (state.funnelView === "quickwins") {
          var wins = ins.quickWins.filter(function (w) {
            return !q || w.query.toLowerCase().indexOf(q) !== -1 || w.path.toLowerCase().indexOf(q) !== -1;
          });
          if (!wins.length) {
            host.innerHTML = '<div class="empty-state">No Quick Win queries match this filter.</div>';
            return;
          }
          host.innerHTML =
            '<table><thead><tr><th>Query &amp; page</th><th class="num">Avg pos</th><th class="num">Impressions</th><th class="num">CTR</th><th class="num">Upside</th><th class="num">Action</th></tr></thead><tbody>' +
            wins.map(function (w) {
              return (
                '<tr>' +
                  '<td class="path-cell"><strong>' + escHtml(w.query) + '</strong><span class="cell-sub">' + escHtml(w.path) + ' &middot; ' + escHtml(w.recommendation) + '</span></td>' +
                  '<td class="num">' + w.position.toFixed(1) + '</td>' +
                  '<td class="num">' + fmtNum(w.impressions) + '</td>' +
                  '<td class="num">' + fmtPct(w.ctr) + '</td>' +
                  '<td class="num"><span class="delta-pos">+' + fmtNum(w.potentialClicks) + '/mo</span></td>' +
                  '<td class="num"><button class="btn btn-ghost" type="button" data-audit-url="' + escHtml(w.pageUrl) + '">Inspect</button></td>' +
                '</tr>'
              );
            }).join("") +
            '</tbody></table>';
          return;
        }

        if (state.funnelView === "decay") {
          var dec = ins.contentDecay.filter(function (d) {
            return !q || d.path.toLowerCase().indexOf(q) !== -1;
          });
          if (!dec.length) {
            host.innerHTML = '<div class="empty-state">No decaying pages detected in the 28-day comparison.</div>';
            return;
          }
          host.innerHTML =
            '<table><thead><tr><th>Page</th><th class="num">Recent 28d</th><th class="num">Prior 28d</th><th class="num">Change</th><th class="num">GEO</th><th class="num">Action</th></tr></thead><tbody>' +
            dec.map(function (d) {
              return (
                '<tr>' +
                  '<td class="path-cell"><span class="path-mono">' + escHtml(d.path) + '</span><span class="cell-sub">' + escHtml(d.recommendation) + '</span></td>' +
                  '<td class="num">' + fmtNum(d.recentClicks) + '</td>' +
                  '<td class="num">' + fmtNum(d.priorClicks) + '</td>' +
                  '<td class="num"><span class="delta-neg">-' + d.dropPercent.toFixed(1) + '% (' + d.clickDelta + ')</span></td>' +
                  '<td class="num">' + scoreInline(d.geoScore, "") + '</td>' +
                  '<td class="num"><button class="btn btn-ghost" type="button" data-audit-url="' + escHtml(d.pageUrl) + '">Inspect</button></td>' +
                '</tr>'
              );
            }).join("") +
            '</tbody></table>';
          return;
        }

        var can = ins.cannibalization.filter(function (c) {
          return !q || c.query.toLowerCase().indexOf(q) !== -1 ||
            c.pages.some(function (p) { return p.path.toLowerCase().indexOf(q) !== -1; });
        });
        if (!can.length) {
          host.innerHTML = '<div class="empty-state">No multi-URL keyword cannibalization detected.</div>';
          return;
        }
        host.innerHTML =
          '<table><thead><tr><th>Competing query</th><th class="num">Pages</th><th class="num">Impressions</th><th>Competing URLs &amp; action</th></tr></thead><tbody>' +
          can.map(function (c) {
            var breakdown = c.pages.slice(0, 3).map(function (p) {
              return p.path + " (" + p.sharePercent.toFixed(0) + "%, pos " + p.position.toFixed(1) + ")";
            }).join(" vs ");
            return (
              '<tr>' +
                '<td><strong>' + escHtml(c.query) + '</strong></td>' +
                '<td class="num">' + c.pageCount + '</td>' +
                '<td class="num">' + fmtNum(c.totalImpressions) + '</td>' +
                '<td><span class="path-mono" style="font-size:12.5px;">' + escHtml(breakdown) + '</span><span class="cell-sub">' + escHtml(c.recommendation) + '</span></td>' +
              '</tr>'
            );
          }).join("") +
          '</tbody></table>';
      }

      function renderCrawlers(activity) {
        state.crawlers = activity;
        var okPct = Math.max(0, Math.min(100, (1 - (activity.errorRate || 0)) * 100));
        document.getElementById("crawler-health-wrap").innerHTML =
          '<span>' + fmtNum(activity.totalRequests) + ' requests</span>' +
          '<div class="health-bar" title="HTTP 2xx vs 4xx/5xx"><div class="health-bar-ok" style="width:' + okPct.toFixed(1) + '%;"></div></div>' +
          '<strong>' + okPct.toFixed(1) + '% 2xx</strong>';

        var maxBotReq = 1;
        for (var i = 0; i < activity.bots.length; i++) {
          if (activity.bots[i].requests > maxBotReq) maxBotReq = activity.bots[i].requests;
        }
        var totalReq = Math.max(1, activity.totalRequests || 0);

        var tiers = [
          { key: "search", title: "AI Search · 5", color: "var(--cobalt)", total: activity.byCategory.search },
          { key: "agent", title: "Live Agents · 4", color: "var(--teal)", total: activity.byCategory.agent },
          { key: "training", title: "Training · 5", color: "var(--slate-bar)", total: activity.byCategory.training }
        ];

        document.getElementById("crawler-tiers-grid").innerHTML = tiers.map(function (tier) {
          var bots = activity.bots.filter(function (b) { return b.category === tier.key; });
          var share = ((tier.total / totalReq) * 100).toFixed(0);
          var rows = bots.map(function (b) {
            var w = Math.max(3, Math.round((b.requests / maxBotReq) * 100));
            var errNote = b.errorRate >= 0.05
              ? ' <span class="delta-neg">(' + fmtPct(b.errorRate) + ' err)</span>'
              : "";
            return (
              '<div class="bot-telemetry-row">' +
                '<div class="bot-row-top">' +
                  '<div><span class="bot-name">' + escHtml(b.botName) + '</span> <span class="bot-vendor">' + escHtml(b.vendor) + '</span></div>' +
                  '<div class="bot-metric">' + fmtNum(b.requests) + errNote + '</div>' +
                '</div>' +
                '<div class="bot-bar-track"><div class="bot-bar-fill" style="width:' + w + '%;background:' + tier.color + ';"></div></div>' +
              '</div>'
            );
          }).join("");
          return (
            '<div class="tier-col">' +
              '<div class="tier-head">' +
                '<span class="tier-title">' + tier.title + '</span>' +
                '<span class="tier-total">' + fmtNum(tier.total) + ' (' + share + '%)</span>' +
              '</div>' +
              rows +
            '</div>'
          );
        }).join("");
      }

      function loadDashboard() {
        var refreshBtn = document.getElementById("refresh-funnel-btn");
        refreshBtn.classList.add("spinning");
        var q = "?days=" + encodeURIComponent(state.days);
        Promise.all([
          apiFetch("/api/overview" + q),
          apiFetch("/api/funnel" + q + "&limit=40"),
          apiFetch("/api/insights" + q),
          apiFetch("/api/crawlers" + q)
        ]).then(function (results) {
          state.funnel = results[1];
          state.insights = results[2];
          renderOverview(results[0]);
          renderFunnelView();
          renderCrawlers(results[3]);
        }).catch(function (err) {
          document.getElementById("funnel-view-host").innerHTML =
            '<div class="empty-state" style="color:var(--rose);">Failed to load telemetry: ' + escHtml(err.message) + '</div>';
        }).finally(function () {
          refreshBtn.classList.remove("spinning");
        });
      }

      function getCurrentFixKitArtifact() {
        if (!state.auditReport) return null;
        var fk = state.auditReport.fixKit.artifacts;
        if (state.fixKitArtifact === "robotsTxt") {
          return fk.robotsTxt.presets[state.robotsPreset] || fk.robotsTxt;
        }
        return fk[state.fixKitArtifact] || null;
      }

      function renderFixKitView() {
        var artifact = getCurrentFixKitArtifact();
        if (!artifact) return;
        var toggle = document.getElementById("robots-preset-toggle");
        toggle.style.display = state.fixKitArtifact === "robotsTxt" ? "inline-flex" : "none";

        document.getElementById("fixkit-summary").textContent = artifact.filename + " · " + artifact.summary;
        var codeStr = String(artifact.code || "");
        var lineCount = Math.max(1, codeStr.split("\\n").length);
        var nums = [];
        for (var i = 1; i <= lineCount; i++) nums.push(String(i));
        document.getElementById("fixkit-gutter").textContent = nums.join("\\n");
        document.getElementById("fixkit-code").textContent = codeStr;
      }

      function renderAuditReport(report) {
        state.auditReport = report;
        document.getElementById("audit-results").style.display = "block";
        var ai = report.intelligence.aiEcosystem;
        var seo2027 = report.intelligence.seo2027;
        var rs = report.intelligence.readinessSummary;
        var purposeLabels = {
          brand: "Brand homepage",
          product: "Product / Service",
          article: "Article / Guide",
          tool: "Interactive tool",
          unknown: "General web page"
        };
        var purposeType =
          (report.geo && report.geo.purpose && typeof report.geo.purpose === "object"
            ? report.geo.purpose.type
            : report.geo && report.geo.purpose) ||
          (report.fixKit && report.fixKit.detectedPurpose) ||
          "unknown";
        var purposeLabel = purposeLabels[purposeType] || String(purposeType);

        var r = 42;
        var circ = 2 * Math.PI * r;
        var pct = Math.max(0, Math.min(100, Number(report.overallScore) || 0));
        var offset = circ * (1 - pct / 100);
        var ringColor = scoreColorVar(pct);

        document.getElementById("audit-scorecard").innerHTML =
          '<div class="scorecard-hero">' +
            '<div class="ring-wrap">' +
              '<svg class="ring-svg" viewBox="0 0 98 98" aria-label="Overall score ' + Math.round(pct) + ' out of 100">' +
                '<circle class="ring-track" cx="49" cy="49" r="' + r + '" />' +
                '<circle class="ring-progress" cx="49" cy="49" r="' + r + '" stroke="' + ringColor + '" stroke-dasharray="' + circ.toFixed(2) + '" stroke-dashoffset="' + offset.toFixed(2) + '" />' +
              '</svg>' +
              '<div class="ring-center">' +
                '<span class="ring-score">' + Math.round(pct) + '</span>' +
                '<span class="ring-grade">Grade ' + escHtml(report.overallGrade) + '</span>' +
              '</div>' +
            '</div>' +
            '<div class="scorecard-meta">' +
              '<div class="scorecard-url">' + escHtml(report.finalUrl) + '</div>' +
              '<div class="scorecard-purpose">' + escHtml(purposeLabel) + '</div>' +
              '<div class="scorecard-time">Audited ' + escHtml(fmtTimestamp(report.auditedAt)) + ' &middot; 0 LLM tokens</div>' +
            '</div>' +
          '</div>' +
          '<div class="scorecard-tiles">' +
            '<div class="metric-tile">' +
              '<div class="metric-tile-label">GEO score</div>' +
              '<div class="metric-tile-val">' + Math.round(report.geo.score) + ' <span class="kpi-slash">/ 100</span></div>' +
              '<div class="metric-tile-sub">Grade ' + escHtml(report.geo.grade) + ' &middot; 5 dimensions</div>' +
            '</div>' +
            '<div class="metric-tile">' +
              '<div class="metric-tile-label">Technical SEO</div>' +
              '<div class="metric-tile-val">' + Math.round(report.seo.score) + ' <span class="kpi-slash">/ 100</span></div>' +
              '<div class="metric-tile-sub">Grade ' + escHtml(report.seo.grade) + ' &middot; ' + report.seo.checks.length + ' checks</div>' +
            '</div>' +
            '<div class="metric-tile">' +
              '<div class="metric-tile-label">2027 readiness</div>' +
              '<div class="metric-tile-val">' + Math.round(rs.score) + ' <span class="kpi-slash">/ 100</span></div>' +
              '<div class="metric-tile-sub">' + escHtml(rs.label) + '</div>' +
            '</div>' +
            '<div class="metric-tile">' +
              '<div class="metric-tile-label">AI search bots</div>' +
              '<div class="metric-tile-val">' + ai.summary.searchAllowed + '/' + ai.summary.searchTotal + '</div>' +
              '<div class="metric-tile-sub">Policy: ' + escHtml(ai.summary.policyProfile) + '</div>' +
            '</div>' +
          '</div>';

        var dimOrder = ["crawlability", "readability", "structure", "citability", "entity"];
        var allFindings = (report.geo && report.geo.findings) || [];
        var allFixes = (report.geo && report.geo.fixes) || [];

        document.getElementById("audit-dims").innerHTML = dimOrder.map(function (id) {
          var d = report.geo.dimensions[id];
          if (!d) return "";
          var dimFindings = allFindings.filter(function (f) { return f.dimension === id; }).slice(0, 3);
          var dimFixes = allFixes.filter(function (fx) { return fx.dimension === id; }).slice(0, 2);
          var findingsHtml = dimFindings.map(function (f) {
            return '<div class="dim-finding"><div class="dim-finding-title">' + escHtml(f.title) +
              (f.pointsLost ? ' <span class="delta-neg">(-' + f.pointsLost + ' pts)</span>' : '') +
              '</div><div>' + escHtml(f.detail) + '</div></div>';
          }).join("");
          var fixesHtml = dimFixes.map(function (fx) {
            return '<div class="dim-finding" style="border-left-color:var(--cobalt);"><div class="dim-finding-title">Fix: ' + escHtml(fx.title) +
              ' <span class="delta-pos">(+' + fx.expectedLift + ' pts)</span></div><div>' + escHtml(fx.action) + '</div></div>';
          }).join("");

          return (
            '<details class="dim-item">' +
              '<summary class="dim-summary">' +
                '<div class="dim-row-top">' +
                  '<span class="dim-name">' +
                    '<svg class="dim-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6" /></svg>' +
                    escHtml(d.label) +
                  '</span>' +
                  '<span class="dim-score-val">' + Math.round(d.score) + '</span>' +
                '</div>' +
                '<div class="meter-track"><div class="meter-fill" style="width:' + Math.min(100, Math.max(0, d.score)) + '%;background:' + scoreColorVar(d.score) + ';"></div></div>' +
              '</summary>' +
              '<div class="dim-detail">' +
                '<div>' + escHtml(d.summary || "Scored deterministically from page HTML and crawler directives.") + '</div>' +
                findingsHtml + fixesHtml +
              '</div>' +
            '</details>'
          );
        }).join("");

        var serp = seo2027.serpSocial.serp;
        var og = seo2027.serpSocial.openGraph;
        var hostInitial = (report.host || "W").charAt(0).toUpperCase();
        document.getElementById("audit-serp").innerHTML =
          '<div class="serp-box">' +
            '<div class="serp-source"><span class="serp-favicon">' + escHtml(hostInitial) + '</span><span>' + escHtml(serp.displayUrl || report.finalUrl) + '</span></div>' +
            '<div class="serp-title">' + escHtml(serp.title || "(Missing title tag)") + '</div>' +
            '<div class="serp-desc">' + escHtml(serp.description || "(Missing meta description)") + '</div>' +
          '</div>' +
          '<div class="meta-kv-row">' +
            '<span>Title: <strong>' + escHtml(fmtStatusLabel(serp.titleStatus)) + '</strong></span>' +
            '<span>Description: <strong>' + escHtml(fmtStatusLabel(serp.descriptionStatus)) + '</strong></span>' +
            '<span class="status-inline"><span class="dot ' + (og.complete ? "dot-emerald" : "dot-amber") + '"></span>OpenGraph: ' + (og.complete ? "Complete" : og.missingFields.length + " missing") + '</span>' +
          '</div>';

        var llms = ai.llmsTxt;
        document.getElementById("audit-llms-lint").innerHTML =
          '<div class="card-head" style="margin-bottom:8px;">' +
            '<strong style="font-size:14px;">llms.txt quality</strong>' +
            llmsStatusHtml(llms.status) +
          '</div>' +
          '<div class="meta-kv-row" style="margin-top:0;">' +
            '<span>Score: <strong>' + llms.score + '/100</strong> (' + escHtml(llms.grade) + ')</span>' +
            '<span>Sections: <strong>' + llms.h2SectionCount + '</strong></span>' +
            '<span>Links: <strong>' + llms.markdownLinkCount + '</strong></span>' +
            '<span>llms-full.txt: <strong>' + (llms.llmsFullTxtPresent ? "Present" : "Missing") + '</strong></span>' +
          '</div>' +
          '<p class="card-sub" style="margin-top:8px;">' +
            (llms.issues.length ? escHtml(llms.issues.slice(0, 3).join(" · ")) : "Valid markdown structure with navigable section links.") +
          '</p>';

        document.getElementById("audit-policy-label").innerHTML =
          '<span class="dot dot-cobalt"></span>Policy: ' + escHtml(fmtStatusLabel(ai.summary.policyProfile));

        var tiers = [
          { key: "search", title: "AI Search · 5" },
          { key: "agent", title: "Live Agents · 4" },
          { key: "training", title: "Training · 5" }
        ];
        document.getElementById("audit-bots-grid").innerHTML = tiers.map(function (t) {
          var bots = ai.crawlers.filter(function (c) { return c.category === t.key; });
          var rows = bots.map(function (c) {
            var dotCls = c.status === "blocked" ? "dot-rose" : c.status === "partial" ? "dot-amber" : "dot-emerald";
            var label = c.status === "blocked" ? "Blocked" : c.status === "partial" ? "Partial" : "Allowed";
            return (
              '<div class="access-row">' +
                '<div><span class="bot-name">' + escHtml(c.agent) + '</span> <span class="bot-vendor">' + escHtml(c.vendor) + '</span></div>' +
                '<span class="status-inline"><span class="dot ' + dotCls + '"></span>' + label + '</span>' +
              '</div>'
            );
          }).join("");
          return '<div class="tier-col"><div class="tier-head"><span class="tier-title">' + t.title + '</span></div>' + rows + '</div>';
        }).join("");

        renderFixKitView();
      }

      function runLiveAudit(url, purpose) {
        var btn = document.getElementById("audit-submit-btn");
        var status = document.getElementById("audit-status");
        btn.disabled = true;
        btn.textContent = "Auditing...";
        status.className = "status-line";
        status.textContent = "Inspecting " + url + " (HTML, robots.txt, llms.txt, entity graph, and 14 AI crawlers)...";

        apiFetch("/api/audit", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ url: url, purpose: purpose || "auto", save: true })
        }).then(function (report) {
          status.textContent = "Completed audit for " + report.finalUrl + " at " + fmtTimestamp(report.auditedAt) + ".";
          renderAuditReport(report);
        }).catch(function (err) {
          status.className = "status-line error";
          status.textContent = "Audit failed: " + err.message;
        }).finally(function () {
          btn.disabled = false;
          btn.textContent = "Audit URL";
        });
      }

      function renderCompareReport(report) {
        document.getElementById("compare-results").style.display = "block";
        var w = report.winner;
        var winnerLabel = w.overall === "you" ? report.your.host : w.overall === "competitor" ? report.competitor.host : "Tie";
        var geoDeltaStr = (w.geoDelta >= 0 ? "+" : "") + w.geoDelta;
        var seoDeltaStr = (w.seoDelta >= 0 ? "+" : "") + w.seoDelta;

        document.getElementById("compare-summary").innerHTML =
          '<div class="kpi-card">' +
            '<div class="kpi-label">Overall winner</div>' +
            '<div class="kpi-value" style="font-size:22px;word-break:break-word;">' + escHtml(winnerLabel) + '</div>' +
            '<div class="kpi-sub">' + (w.overall === "tie" ? "Even overall score" : (w.overall === "you" ? "Your site leads" : "Competitor leads")) + '</div>' +
          '</div>' +
          '<div class="kpi-card">' +
            '<div class="kpi-label">Your site</div>' +
            '<div class="kpi-value">' + report.your.geoScore + ' <span class="kpi-slash">/ ' + report.your.seoScore + '</span></div>' +
            '<div class="kpi-sub">GEO / SEO &middot; Ready ' + report.your.readinessScore + '</div>' +
          '</div>' +
          '<div class="kpi-card">' +
            '<div class="kpi-label">Competitor</div>' +
            '<div class="kpi-value">' + report.competitor.geoScore + ' <span class="kpi-slash">/ ' + report.competitor.seoScore + '</span></div>' +
            '<div class="kpi-sub">GEO / SEO &middot; Ready ' + report.competitor.readinessScore + '</div>' +
          '</div>' +
          '<div class="kpi-card">' +
            '<div class="kpi-label">Score delta</div>' +
            '<div class="kpi-value ' + (w.geoDelta >= 0 ? "delta-pos" : "delta-neg") + '">' + escHtml(geoDeltaStr) + '</div>' +
            '<div class="kpi-sub">GEO delta &middot; SEO ' + escHtml(seoDeltaStr) + ' &middot; ' + report.wins.length + ' wins, ' + report.gaps.length + ' gaps</div>' +
          '</div>';

        document.getElementById("compare-dims").innerHTML = report.dimensionDeltas.map(function (d) {
          var halfPct = Math.min(50, Math.round((Math.abs(d.delta) / 100) * 50));
          var barHtml = d.delta > 0
            ? '<div class="diverge-bar diverge-bar-pos" style="width:' + Math.max(3, halfPct) + '%;"></div>'
            : d.delta < 0
              ? '<div class="diverge-bar diverge-bar-neg" style="width:' + Math.max(3, halfPct) + '%;"></div>'
              : "";
          var deltaCls = d.delta > 0 ? "delta-pos" : d.delta < 0 ? "delta-neg" : "cell-muted";
          var signed = (d.delta > 0 ? "+" : "") + d.delta;
          return (
            '<div class="diverge-row">' +
              '<div class="diverge-top">' +
                '<strong>' + escHtml(d.label) + '</strong>' +
                '<span class="diverge-scores">You ' + d.yourScore + ' &middot; Comp ' + d.competitorScore + ' &middot; <span class="' + deltaCls + '">' + signed + '</span></span>' +
              '</div>' +
              '<div class="diverge-track"><div class="diverge-axis"></div>' + barHtml + '</div>' +
            '</div>'
          );
        }).join("");

        document.getElementById("compare-overtake").innerHTML = report.quickestOvertake.length
          ? report.quickestOvertake.map(function (a) {
              return (
                '<div class="overtake-item">' +
                  '<div class="overtake-top">' +
                    '<div><span class="overtake-rank">#' + a.rank + '</span><span class="overtake-title">' + escHtml(a.title) + '</span></div>' +
                    '<span class="overtake-gain">+' + a.estimatedGain + ' pts &middot; ' + escHtml(a.effort) + '</span>' +
                  '</div>' +
                  '<p class="overtake-why">' + escHtml(a.why) + '</p>' +
                '</div>'
              );
            }).join("")
          : '<div class="empty-state">Your site leads or ties across all measured dimensions.</div>';

        document.getElementById("compare-matrix-tbody").innerHTML = report.matrix.map(function (row) {
          var dotCls = row.advantage === "you" ? "dot-emerald" : row.advantage === "competitor" ? "dot-rose" : "dot-muted";
          var advLabel = row.advantage === "you" ? "You" : row.advantage === "competitor" ? "Competitor" : "Tie";
          return (
            '<tr>' +
              '<td><strong>' + escHtml(row.label) + '</strong></td>' +
              '<td>' + escHtml(row.yourValue) + '</td>' +
              '<td>' + escHtml(row.competitorValue) + '</td>' +
              '<td><span class="status-inline"><span class="dot ' + dotCls + '"></span>' + advLabel + '</span></td>' +
            '</tr>'
          );
        }).join("");
      }

      function renderMcpConfig() {
        var endpoint = window.location.origin + "/mcp";
        var tokenHeader = state.authRequired
          ? { Authorization: "Bearer YOUR_AUTH_TOKEN" }
          : undefined;
        var snippet = "";
        var filename = "claude_desktop_config.json";
        if (state.mcpClient === "claude-desktop") {
          filename = "claude_desktop_config.json";
          snippet = JSON.stringify({
            mcpServers: {
              citedock: Object.assign({ url: endpoint }, tokenHeader ? { headers: tokenHeader } : {})
            }
          }, null, 2);
        } else if (state.mcpClient === "cursor") {
          filename = ".cursor/mcp.json";
          snippet = JSON.stringify({
            mcpServers: {
              "citedock-remote": Object.assign({ type: "http", url: endpoint }, tokenHeader ? { headers: tokenHeader } : {})
            }
          }, null, 2);
        } else if (state.mcpClient === "antigravity") {
          filename = "mcp_config.json";
          snippet = JSON.stringify({
            mcpServers: {
              citedock: Object.assign({ serverUrl: endpoint }, tokenHeader ? { headers: tokenHeader } : {})
            }
          }, null, 2);
        } else {
          filename = "shell command";
          snippet = "claude mcp add --transport http citedock " + endpoint +
            (state.authRequired ? ' --header "Authorization: Bearer YOUR_AUTH_TOKEN"' : "");
        }
        document.getElementById("mcp-filename").textContent = filename;
        document.getElementById("mcp-config-code").textContent = snippet;
      }

      function testMcpEndpoint() {
        var btn = document.getElementById("test-mcp-btn");
        var resEl = document.getElementById("mcp-test-result");
        btn.disabled = true;
        resEl.innerHTML = '<span class="dot dot-cobalt"></span>Testing POST /mcp...';
        var t0 = performance.now();

        apiFetch("/mcp", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })
        }).then(function (data) {
          var ms = Math.max(1, Math.round(performance.now() - t0));
          var tools = data && data.result && Array.isArray(data.result.tools) ? data.result.tools.length : 0;
          if (data && data.error) {
            resEl.innerHTML = '<span class="dot dot-rose"></span>' + escHtml(data.error.message || "RPC error");
          } else {
            resEl.innerHTML = '<span class="dot dot-emerald"></span>' + tools + ' tools active &middot; ' + ms + ' ms';
          }
        }).catch(function (err) {
          resEl.innerHTML = '<span class="dot dot-rose"></span>' + escHtml(err.message);
        }).finally(function () {
          btn.disabled = false;
        });
      }

      function loadSyncStatus() {
        apiFetch("/api/sync-status").then(function (data) {
          var c = data.connectors;
          var items = [
            { name: "Cloudflare D1", ok: c.d1.bound, detail: c.d1.hasData ? "Live rows synced" : "Bound (awaiting first sync)" },
            { name: "Google Search Console", ok: c.gsc.configured, detail: c.gsc.siteUrl || "Configure GSC_CLIENT_EMAIL, GSC_PRIVATE_KEY, GSC_SITE_URL" },
            { name: "Bing Webmaster Tools", ok: c.bing.configured, detail: c.bing.siteUrl || "Configure BING_API_KEY and BING_SITE_URL" },
            { name: "Cloudflare AI Bots", ok: c.cfBots.configured, detail: c.cfBots.zoneId ? ("Zone " + c.cfBots.zoneId) : "Configure CF_API_TOKEN and CF_ZONE_ID" },
            { name: "PageSpeed Insights v5", ok: c.pagespeed.configured, detail: c.pagespeed.configured ? "API key active" : "Optional GOOGLE_PAGESPEED_API_KEY" }
          ];
          document.getElementById("connector-status-list").innerHTML = items.map(function (it) {
            return (
              '<div class="connector-row">' +
                '<div><div class="connector-name">' + escHtml(it.name) + '</div><div class="connector-detail">' + escHtml(it.detail) + '</div></div>' +
                '<span class="status-inline"><span class="dot ' + (it.ok ? "dot-emerald" : "dot-muted") + '"></span>' + (it.ok ? "Connected" : "Not set") + '</span>' +
              '</div>'
            );
          }).join("");

          var tbody = document.getElementById("sync-runs-tbody");
          tbody.innerHTML = data.runs.length
            ? data.runs.map(function (r) {
                var dotCls = r.status === "ok" ? "dot-emerald" : r.status === "error" ? "dot-rose" : "dot-amber";
                return (
                  '<tr>' +
                    '<td><code class="mono-tag">' + escHtml(r.source) + '</code></td>' +
                    '<td><span class="status-inline"><span class="dot ' + dotCls + '"></span>' + escHtml(r.status) + '</span></td>' +
                    '<td class="num">' + fmtNum(r.rows_written) + '</td>' +
                    '<td class="cell-muted">' + escHtml(fmtTimestamp(r.started_at)) + '</td>' +
                    '<td class="cell-muted">' + escHtml(fmtTimestamp(r.finished_at)) + '</td>' +
                    '<td class="cell-muted">' + escHtml(r.error || (data.demoMode ? "Sample run (demo mode)" : "Completed")) + '</td>' +
                  '</tr>'
                );
              }).join("")
            : '<tr><td colspan="6" class="empty-state">No sync runs recorded yet.</td></tr>';
        }).catch(function (err) {
          document.getElementById("connector-status-list").innerHTML =
            '<div class="status-line error">Could not load sync status: ' + escHtml(err.message) + '</div>';
        });
      }

      function triggerManualSync(mode) {
        var status = document.getElementById("sync-action-status");
        status.className = "status-line";
        status.textContent = "Running " + mode + " connector sync...";
        apiFetch("/api/sync", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ mode: mode })
        }).then(function (res) {
          var summary = (res.steps || []).map(function (s) {
            return s.source + ": " + s.status + " (" + s.rowsWritten + " rows)";
          }).join(" · ");
          status.textContent = "Sync complete: " + (summary || "done");
          loadSyncStatus();
          loadDashboard();
        }).catch(function (err) {
          status.className = "status-line error";
          status.textContent = "Sync failed: " + err.message;
        });
      }

      function flashCopied(btn) {
        var prevHtml = btn.innerHTML;
        btn.classList.add("copied");
        btn.innerHTML =
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12" /></svg>' +
          '<span>Copied</span>';
        setTimeout(function () {
          btn.classList.remove("copied");
          btn.innerHTML = prevHtml;
        }, 1500);
      }

      function copyText(text, btn) {
        if (!navigator.clipboard) return;
        navigator.clipboard.writeText(text).then(function () {
          flashCopied(btn);
        }).catch(function () {});
      }

      function downloadFixKitFile() {
        var artifact = getCurrentFixKitArtifact();
        if (!artifact) return;
        var blob = new Blob([artifact.code || ""], { type: "text/plain;charset=utf-8" });
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = artifact.filename || "citedock-fix.txt";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      }

      // Sync initial theme UI state
      applyTheme(document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light");

      // Delegated click handler
      document.addEventListener("click", function (ev) {
        var target = ev.target;
        if (!target || !target.closest) return;

        var brandLink = target.closest("[data-nav-tab]");
        if (brandLink) {
          ev.preventDefault();
          switchTab(brandLink.getAttribute("data-nav-tab"));
          return;
        }

        var tabBtn = target.closest("[data-tab]");
        if (tabBtn) {
          switchTab(tabBtn.getAttribute("data-tab"));
          return;
        }

        var jumpBtn = target.closest("[data-jump-tab]");
        if (jumpBtn) {
          switchTab(jumpBtn.getAttribute("data-jump-tab"));
          return;
        }

        var themeBtn = target.closest("[data-set-theme]");
        if (themeBtn) {
          applyTheme(themeBtn.getAttribute("data-set-theme"));
          return;
        }

        var daysBtn = target.closest("[data-days]");
        if (daysBtn) {
          state.days = Number(daysBtn.getAttribute("data-days")) || 28;
          var allDays = document.querySelectorAll("[data-days]");
          for (var i = 0; i < allDays.length; i++) {
            allDays[i].classList.toggle("active", allDays[i] === daysBtn);
          }
          loadDashboard();
          return;
        }

        var seriesBtn = target.closest("[data-series]");
        if (seriesBtn) {
          var sKey = seriesBtn.getAttribute("data-series");
          if (sKey === "clicks") {
            if (state.showClicks && !state.showAi) return;
            state.showClicks = !state.showClicks;
            seriesBtn.classList.toggle("off", !state.showClicks);
            seriesBtn.setAttribute("aria-pressed", state.showClicks ? "true" : "false");
          } else {
            if (state.showAi && !state.showClicks) return;
            state.showAi = !state.showAi;
            seriesBtn.classList.toggle("off", !state.showAi);
            seriesBtn.setAttribute("aria-pressed", state.showAi ? "true" : "false");
          }
          if (state.overview && state.overview.dailyTrend) {
            renderTrendChart(state.overview.dailyTrend);
          }
          return;
        }

        var jumpBs = target.closest("#kpi-jump-blindspots");
        if (jumpBs) {
          setFunnelView("blindspots");
          var sec = document.getElementById("funnel-section");
          if (sec && sec.scrollIntoView) sec.scrollIntoView({ behavior: "smooth", block: "start" });
          return;
        }

        var fvBtn = target.closest("[data-funnel-view]");
        if (fvBtn) {
          setFunnelView(fvBtn.getAttribute("data-funnel-view"));
          return;
        }

        var auditJump = target.closest("[data-audit-url]");
        if (auditJump) {
          var url = auditJump.getAttribute("data-audit-url");
          document.getElementById("audit-url-input").value = url;
          switchTab("audit");
          runLiveAudit(url, "auto");
          return;
        }

        var artBtn = target.closest("[data-artifact]");
        if (artBtn) {
          state.fixKitArtifact = artBtn.getAttribute("data-artifact");
          var allArt = document.querySelectorAll("[data-artifact]");
          for (var a = 0; a < allArt.length; a++) {
            var isA = allArt[a] === artBtn;
            allArt[a].classList.toggle("active", isA);
            allArt[a].setAttribute("aria-selected", isA ? "true" : "false");
          }
          renderFixKitView();
          return;
        }

        var presetBtn = target.closest("[data-preset]");
        if (presetBtn) {
          state.robotsPreset = presetBtn.getAttribute("data-preset");
          var allPre = document.querySelectorAll("[data-preset]");
          for (var p = 0; p < allPre.length; p++) {
            allPre[p].classList.toggle("active", allPre[p] === presetBtn);
          }
          renderFixKitView();
          return;
        }

        var clientBtn = target.closest("[data-client]");
        if (clientBtn) {
          state.mcpClient = clientBtn.getAttribute("data-client");
          var allCli = document.querySelectorAll("[data-client]");
          for (var c = 0; c < allCli.length; c++) {
            var isC = allCli[c] === clientBtn;
            allCli[c].classList.toggle("active", isC);
            allCli[c].setAttribute("aria-selected", isC ? "true" : "false");
          }
          renderMcpConfig();
        }
      });

      document.getElementById("mobile-theme-toggle").addEventListener("click", function () {
        var next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
        applyTheme(next);
      });

      document.getElementById("funnel-filter-input").addEventListener("input", function (ev) {
        state.filterQuery = ev.target.value || "";
        renderFunnelView();
      });

      document.getElementById("refresh-funnel-btn").addEventListener("click", loadDashboard);

      document.getElementById("auth-token-save").addEventListener("click", function () {
        var val = document.getElementById("auth-token-input").value.trim();
        setToken(val);
        document.getElementById("auth-bar").classList.remove("visible");
        loadDashboard();
      });

      document.getElementById("audit-form").addEventListener("submit", function (ev) {
        ev.preventDefault();
        var url = document.getElementById("audit-url-input").value.trim();
        var purpose = document.getElementById("audit-purpose-select").value;
        if (url) runLiveAudit(url, purpose);
      });

      document.getElementById("copy-fixkit-btn").addEventListener("click", function () {
        copyText(document.getElementById("fixkit-code").textContent || "", this);
      });

      document.getElementById("download-fixkit-btn").addEventListener("click", downloadFixKitFile);

      document.getElementById("compare-form").addEventListener("submit", function (ev) {
        ev.preventDefault();
        var yourUrl = document.getElementById("compare-your-url").value.trim();
        var compUrl = document.getElementById("compare-comp-url").value.trim();
        if (!yourUrl || !compUrl) return;
        var btn = document.getElementById("compare-submit-btn");
        var status = document.getElementById("compare-status");
        btn.disabled = true;
        btn.textContent = "Comparing...";
        status.className = "status-line";
        status.textContent = "Comparing " + yourUrl + " against " + compUrl + "...";
        apiFetch("/api/compare", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ yourUrl: yourUrl, competitorUrl: compUrl })
        }).then(function (report) {
          status.textContent = "Comparison completed at " + fmtTimestamp(report.comparedAt) + ".";
          renderCompareReport(report);
        }).catch(function (err) {
          status.className = "status-line error";
          status.textContent = "Comparison failed: " + err.message;
        }).finally(function () {
          btn.disabled = false;
          btn.textContent = "Compare sites";
        });
      });

      document.getElementById("copy-mcp-config-btn").addEventListener("click", function () {
        copyText(document.getElementById("mcp-config-code").textContent || "", this);
      });

      document.getElementById("test-mcp-btn").addEventListener("click", testMcpEndpoint);

      document.getElementById("sync-incremental-btn").addEventListener("click", function () {
        triggerManualSync("incremental");
      });

      document.getElementById("sync-backfill-btn").addEventListener("click", function () {
        triggerManualSync("backfill");
      });

      var resizeTimer = null;
      window.addEventListener("resize", function () {
        if (resizeTimer) clearTimeout(resizeTimer);
        resizeTimer = setTimeout(function () {
          if (state.overview && state.overview.dailyTrend && state.activeTab === "funnel") {
            renderTrendChart(state.overview.dailyTrend);
          }
        }, 120);
      });

      renderMcpConfig();
      loadDashboard();
    })();
  </script>
</body>
</html>`;
}

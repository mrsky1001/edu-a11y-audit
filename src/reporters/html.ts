import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { AuditSummary, PageAuditResult } from '../types.js';

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeSafeHref(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return escapeHtml(parsed.href);
    }
  } catch {
    // Fall through to safe fallback
  }
  return '#';
}

function scoreToneClass(score: number): string {
  if (score >= 90) return 'tone-good';
  if (score >= 70) return 'tone-warn';
  return 'tone-bad';
}

function renderPageHtml(page: PageAuditResult, index: number): string {
  const safeUrl = escapeHtml(page.url);
  const safeHref = sanitizeSafeHref(page.url);
  const safeTitle = escapeHtml(page.title || page.url);

  const axeRows = page.axeViolations
    .map((v) => {
      const sampleSnippets = v.nodes
        .slice(0, 3)
        .map(
          (node) =>
            `<div class="snippet"><code>${escapeHtml(node.target.join(' '))}</code><pre>${escapeHtml(node.html)}</pre></div>`,
        )
        .join('');

      return `<tr>
        <td><code>${escapeHtml(v.id)}</code></td>
        <td><span class="badge badge-${escapeHtml(v.impact)}">${escapeHtml(v.impact)}</span></td>
        <td><span class="badge badge-${escapeHtml(v.priority)}">${escapeHtml(v.priority)}</span></td>
        <td>${v.obligations.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join(' ')}</td>
        <td>
          <strong>${escapeHtml(v.help)}</strong>
          <p>${escapeHtml(v.description)}</p>
          <a href="${sanitizeSafeHref(v.helpUrl)}" target="_blank" rel="noopener noreferrer">Rule documentation</a>
          ${sampleSnippets}
        </td>
      </tr>`;
    })
    .join('\n');

  const mediaRows = page.mediaFindings
    .map(
      (m) => `<tr>
        <td><code>&lt;${escapeHtml(m.elementType)}&gt;</code></td>
        <td><code>${escapeHtml(m.issueType)}</code></td>
        <td><span class="badge badge-${escapeHtml(m.severity)}">${escapeHtml(m.severity)}</span></td>
        <td><span class="badge badge-${escapeHtml(m.priority)}">${escapeHtml(m.priority)}</span></td>
        <td>${m.obligations.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join(' ')}</td>
        <td>
          <code>${escapeHtml(m.selector)}</code>
          <p>${escapeHtml(m.message)}</p>
          <p class="rec"><strong>Remediation:</strong> ${escapeHtml(m.recommendation)}</p>
          ${m.snippet ? `<pre>${escapeHtml(m.snippet)}</pre>` : ''}
        </td>
      </tr>`,
    )
    .join('\n');

  return `<article class="card page-card">
    <header class="page-header">
      <div>
        <h3>${index + 1}. ${safeTitle}</h3>
        <p class="muted"><a href="${safeHref}" target="_blank" rel="noopener noreferrer">${safeUrl}</a> · HTTP ${page.statusCode}</p>
      </div>
      <div class="score-pill ${scoreToneClass(page.pageScore)}">${page.pageScore}/100</div>
    </header>
    <p class="meta-line">
      WCAG violations: <strong>${page.axeViolations.length}</strong> ·
      Videos: <strong>${page.mediaSummary.videoCount}</strong> ·
      Audio: <strong>${page.mediaSummary.audioCount}</strong> ·
      Embedded media iframes: <strong>${page.mediaSummary.iframeMediaCount}</strong> ·
      Media issues: <strong>${page.mediaSummary.issuesCount}</strong>
    </p>
    ${
      page.axeViolations.length > 0
        ? `<h4>WCAG 2.1 AA Findings</h4>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Rule</th><th>Impact</th><th>Priority</th><th>Obligations</th><th>Details</th></tr></thead>
              <tbody>${axeRows}</tbody>
            </table>
          </div>`
        : '<p class="ok-note">No automated WCAG 2.1 AA violations detected.</p>'
    }
    ${
      page.mediaFindings.length > 0
        ? `<h4>Multimodal Media Findings</h4>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Element</th><th>Issue</th><th>Severity</th><th>Priority</th><th>Obligations</th><th>Details &amp; Remediation</th></tr></thead>
              <tbody>${mediaRows}</tbody>
            </table>
          </div>`
        : '<p class="ok-note">No multimodal media track or transcript issues detected.</p>'
    }
  </article>`;
}

export function formatHtmlReport(summary: AuditSummary): string {
  const safeTarget = escapeHtml(summary.targetUrl);
  const safeTargetHref = sanitizeSafeHref(summary.targetUrl);

  const obligationRows = Object.entries(summary.byObligation)
    .map(
      ([tag, count]) =>
        `<tr><td><span class="tag">${escapeHtml(tag)}</span></td><td>${count}</td></tr>`,
    )
    .join('\n');

  const pagesHtml = summary.pages
    .map((page, index) => renderPageHtml(page, index))
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Accessibility Audit Report — ${safeTarget}</title>
  <style>
    :root {
      --bg: #f6f8fb;
      --surface: #ffffff;
      --surface-alt: #f0f4f9;
      --text: #0f172a;
      --muted: #475569;
      --border: #d8e1eb;
      --accent: #0078d4;
      --accent-soft: #e6f2fc;
      --good: #15803d;
      --warn: #b45309;
      --bad: #b91c1c;
    }
    @media (prefers-color-scheme: dark) {
      :root:not([data-theme="light"]) {
        --bg: #0b1220;
        --surface: #121c2f;
        --surface-alt: #18253d;
        --text: #e2e8f0;
        --muted: #94a3b8;
        --border: #25344d;
        --accent: #38a0f5;
        --accent-soft: #102a46;
        --good: #4ade80;
        --warn: #fbbf24;
        --bad: #f87171;
      }
    }
    :root[data-theme="dark"] {
      --bg: #0b1220;
      --surface: #121c2f;
      --surface-alt: #18253d;
      --text: #e2e8f0;
      --muted: #94a3b8;
      --border: #25344d;
      --accent: #38a0f5;
      --accent-soft: #102a46;
      --good: #4ade80;
      --warn: #fbbf24;
      --bad: #f87171;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }
    a { color: var(--accent); }
    .container { max-width: 1120px; margin: 0 auto; padding: 24px 16px 48px; }
    .topbar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
      flex-wrap: wrap;
      margin-bottom: 20px;
      border-bottom: 2px solid var(--accent);
      padding-bottom: 14px;
    }
    .theme-btn {
      background: var(--surface);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 8px 12px;
      cursor: pointer;
      font-weight: 600;
    }
    .theme-btn:hover { border-color: var(--accent); }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
      gap: 14px;
      margin-bottom: 20px;
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 16px;
    }
    .metric-label { font-size: 0.85rem; color: var(--muted); margin: 0; }
    .metric-value { font-size: 1.85rem; font-weight: 700; margin: 4px 0 0; }
    .tone-good { color: var(--good); }
    .tone-warn { color: var(--warn); }
    .tone-bad { color: var(--bad); }
    .two-col {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
      gap: 16px;
      margin-bottom: 24px;
    }
    .page-card { margin-bottom: 18px; }
    .page-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
    }
    .score-pill {
      font-weight: 700;
      font-size: 1.1rem;
      padding: 6px 12px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--surface-alt);
      white-space: nowrap;
    }
    .muted { color: var(--muted); font-size: 0.9rem; }
    .meta-line { font-size: 0.92rem; color: var(--muted); }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 0.9rem; margin-top: 8px; }
    th, td {
      border: 1px solid var(--border);
      padding: 8px 10px;
      text-align: left;
      vertical-align: top;
    }
    th { background: var(--surface-alt); }
    .tag {
      display: inline-block;
      padding: 2px 7px;
      border-radius: 6px;
      background: var(--accent-soft);
      color: var(--accent);
      font-size: 0.8rem;
      font-weight: 600;
      margin: 1px 0;
    }
    .badge {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 0.78rem;
      font-weight: 700;
      text-transform: uppercase;
      border: 1px solid var(--border);
      background: var(--surface-alt);
    }
    .badge-critical, .badge-high { color: var(--bad); }
    .badge-serious, .badge-moderate, .badge-medium { color: var(--warn); }
    .badge-minor, .badge-low { color: var(--good); }
    pre {
      background: var(--surface-alt);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 8px;
      overflow-x: auto;
      font-size: 0.8rem;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .snippet { margin-top: 8px; }
    .rec { margin: 6px 0; }
    .ok-note { color: var(--good); font-weight: 600; }
  </style>
</head>
<body>
  <main class="container">
    <header class="topbar">
      <div>
        <h1>edu-a11y-audit Report</h1>
        <p class="muted">
          Target: <a href="${safeTargetHref}" target="_blank" rel="noopener noreferrer">${safeTarget}</a>
          · Version ${escapeHtml(summary.toolVersion)}
          · Completed ${escapeHtml(summary.completedAt)}
        </p>
      </div>
      <button type="button" class="theme-btn" id="themeToggle">Toggle Light / Dark</button>
    </header>

    <section class="grid" aria-label="Audit summary metrics">
      <div class="card">
        <p class="metric-label">Overall Score</p>
        <p class="metric-value ${scoreToneClass(summary.overallScore)}">${summary.overallScore}/100</p>
      </div>
      <div class="card">
        <p class="metric-label">Pages Audited</p>
        <p class="metric-value">${summary.pagesAudited}</p>
      </div>
      <div class="card">
        <p class="metric-label">WCAG 2.1 AA Violations</p>
        <p class="metric-value">${summary.totalAxeViolations}</p>
      </div>
      <div class="card">
        <p class="metric-label">Multimodal Media Issues</p>
        <p class="metric-value">${summary.totalMediaIssues}</p>
      </div>
    </section>

    <section class="two-col">
      <div class="card">
        <h2>Priority Breakdown</h2>
        <table>
          <thead><tr><th>Priority</th><th>Count</th></tr></thead>
          <tbody>
            <tr><td><span class="badge badge-high">high</span></td><td>${summary.byPriority.high}</td></tr>
            <tr><td><span class="badge badge-medium">medium</span></td><td>${summary.byPriority.medium}</td></tr>
            <tr><td><span class="badge badge-low">low</span></td><td>${summary.byPriority.low}</td></tr>
          </tbody>
        </table>
      </div>
      <div class="card">
        <h2>Obligation Breakdown</h2>
        <table>
          <thead><tr><th>Obligation Tag</th><th>Count</th></tr></thead>
          <tbody>${obligationRows}</tbody>
        </table>
      </div>
    </section>

    <section>
      <h2>Page Results</h2>
      ${pagesHtml}
    </section>
  </main>
  <script>
    (function () {
      var btn = document.getElementById('themeToggle');
      if (!btn) return;
      btn.addEventListener('click', function () {
        var root = document.documentElement;
        var current = root.getAttribute('data-theme');
        if (current === 'dark') {
          root.setAttribute('data-theme', 'light');
        } else if (current === 'light') {
          root.setAttribute('data-theme', 'dark');
        } else {
          var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
          root.setAttribute('data-theme', prefersDark ? 'light' : 'dark');
        }
      });
    })();
  </script>
</body>
</html>
`;
}

export async function writeHtmlReport(
  summary: AuditSummary,
  outDir: string,
): Promise<string> {
  await mkdir(outDir, { recursive: true });
  const filePath = join(outDir, 'audit-report.html');
  await writeFile(filePath, formatHtmlReport(summary), 'utf8');
  return filePath;
}

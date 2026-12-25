# edu-a11y-audit

**Automated WCAG 2.1 AA and Multimodal Media Accessibility Auditing CLI & GitHub Action for Higher Education and Public-Sector Websites.**

`edu-a11y-audit` crawls a target site (via `sitemap.xml` or bounded same-origin link discovery), runs Playwright + `@axe-core/playwright` WCAG 2.1 Level AA checks alongside a dedicated **Multimodal Media Accessibility Module** for `<video>`, `<audio>`, and embedded media `<iframe>` elements, and generates structured **JSON**, **Markdown**, and **HTML** reports with a deterministic `0–100` score.

---

## Why This Tool Exists

Public universities, community colleges, K–12 school districts, and state/local government portals face strict web and mobile accessibility obligations under **ADA Title II (`28 CFR part 35 subpart H`, `89 FR 31320`)**. Following the U.S. Department of Justice's 2024 final rule and subsequent 1-year compliance extension interim final rule, public entities face upcoming conformance deadlines of:

- **April 26, 2027** — Public entities with a total population of 50,000 or more (and most public universities and large urban school districts).
- **April 26, 2028** — Smaller public entities with a total population under 50,000 and special district governments.

Standard automated checkers routinely overlook **course media, lecture recordings, and embedded players**—where missing captions, missing audio descriptions, missing transcripts, and unlabelled or autoplaying controls create immediate barriers for deaf, hard-of-hearing, blind, and low-vision learners. `edu-a11y-audit` bridges that gap in a single zero-config CLI and CI pipeline.

---

## Key Capabilities

- **Bounded Same-Origin Crawler & Sitemap Discovery:** Discovers pages via `--sitemap` (supporting `<urlset>` and 1-level `<sitemapindex>`) or breadth-first same-origin link traversal capped by `--max-pages`. Skips non-HTML assets (`.pdf`, `.zip`, `.mp4`, `.png`, etc.) and enforces SSRF validation (blocking `localhost`/private ranges by default unless `--allow-local` is set, and unconditionally blocking link-local/cloud metadata ranges `169.254.0.0/16` and `fe80::/10`).
- **WCAG 2.1 Level A & AA Engine:** Powered by Playwright headless Chromium and `@axe-core/playwright` (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`).
- **Multimodal Media Accessibility Module (`src/media-audit.ts`):**
  - **`<video>`:** Verifies `<track kind="captions">` / `<track kind="subtitles">` with a valid non-empty `src`, `<track kind="descriptions">` for audio description, and accessible controls / safe `autoplay` (`muted` + pause controls).
  - **`<audio>`:** Checks transcript associations (`aria-describedby`, adjacent/parent `<details>` or transcript container, or page-level transcript link) plus native/custom controls and accessible labeling (`aria-label`, `aria-labelledby`, or `<figure><figcaption>`).
  - **Embedded Media `<iframe>`:** Audits YouTube, Vimeo, Kaltura, Panopto, Wistia, SoundCloud, and audio/video player embeds for non-empty `title` attributes and nearby/page-level transcript links.
- **Deterministic Scoring (`0–100`) & Obligation Mapping:** Maps every axe-core and media finding to priority (`high`, `medium`, `low`) and obligation tags (`wcag-2.1-aa`, `multimedia-captions`, `multimedia-audio-description`, `perceivable`, `operable`, `understandable`, `robust`).
- **Three Report Formats:**
  - `audit-report.json` — Machine-readable summary and per-page findings for dashboards and CI gates.
  - `audit-report.md` — Concise remediation table suitable for GitHub issues, pull requests, and accessibility reviews.
  - `audit-report.html` — Self-contained HTML report with Light/Dark theme support and escaped DOM snippets.

---

## Quick Start (CLI)

### Prerequisites

- Node.js **20+**

### Install & Build from Source

```bash
git clone https://github.com/mrsky1001/edu-a11y-audit.git
cd edu-a11y-audit
npm install
npx playwright install chromium
npm run build
```

### Run an Audit

```bash
node dist/cli.js https://example.edu \
  --max-pages 10 \
  --out ./a11y-report \
  --formats json,html,md \
  --fail-under 80
```

### CLI Options

```text
edu-a11y-audit <url> [options]
  --max-pages <N>        Maximum number of same-origin pages to audit (default: 10, integer >= 1)
  --sitemap <url>        Optional sitemap.xml URL for URL discovery
  --out <dir>            Output directory for reports (default: "./a11y-report")
  --formats <list>       Comma-separated subset of json,html,md (default: "json,html,md")
  --fail-under <score>   Exit with code 1 if overallScore < score (0-100)
  --allow-local          Allow localhost/127.0.0.1 targets (link-local/metadata always blocked)
```

### Exit Codes

- `0` — Audit succeeded and `overallScore >= fail-under` (when `--fail-under` is provided).
- `1` — Audit succeeded, but `overallScore < fail-under`.
- `2` — Invalid CLI arguments, unsafe/blocked URL, or fatal entry/browser-launch failure.

Every run prints a deterministic stdout summary line including `SCORE: <N>`.

---

## GitHub Action Usage

Add `edu-a11y-audit` to your CI workflow to audit a staging or preview deployment and fail builds below your accessibility threshold:

```yaml
name: Accessibility Audit

on:
  pull_request:
  workflow_dispatch:

jobs:
  a11y:
    runs-on: ubuntu-latest
    steps:
      - name: Run edu-a11y-audit
        id: audit
        uses: mrsky1001/edu-a11y-audit@main
        with:
          url: https://staging.example.edu
          max-pages: '10'
          formats: 'json,html,md'
          fail-under: '80'

      - name: Upload accessibility reports
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: a11y-report
          path: ${{ steps.audit.outputs.report-dir }}
```

### Action Inputs & Outputs

| Input | Default | Description |
| --- | --- | --- |
| `url` | *(required)* | Target entry URL to audit |
| `max-pages` | `10` | Maximum number of same-origin pages |
| `sitemap` | `""` | Optional `sitemap.xml` URL |
| `out` | `./a11y-report` | Output directory for reports |
| `formats` | `json,html,md` | Subset of `json,html,md` |
| `fail-under` | `""` | Minimum passing score (`0–100`) |
| `allow-local` | `false` | Allow `localhost` / `127.0.0.1` targets |

Outputs: `score`, `report-dir`, `json-report`, `md-report`, `html-report`.

---

## Scoring Formula

Each audited page starts at `100` and deducts points per detected rule/finding (clamped to `[0, 100]`):

- **WCAG 2.1 AA rule violation (`axe-core`):**
  `base + min(nodes.length, 5) * 1`, where `base` is `critical: 12`, `serious: 8`, `moderate: 4`, `minor: 2`.
- **Multimodal media finding:**
  `critical: 10`, `serious: 7`, `moderate: 4`, `minor: 2`.
- **Overall score:** Rounded arithmetic mean of `pageScore` across all audited pages (`0` if zero pages were audited).

*Note: Automated checks cover roughly 30–50% of WCAG 2.1 AA success criteria (such as color contrast, landmarks, labels, and explicit media tracks/transcripts). Full conformance always requires manual keyboard navigation and screen-reader testing.*

---

## Sample Report Output

### Markdown (`audit-report.md`)

```markdown
# Accessibility & Multimodal Media Audit Report

- **Target URL:** https://staging.example.edu/
- **Pages Audited:** 2
- **Overall Score:** **74/100**
- **Total WCAG Rule Violations:** 3
- **Total Media Findings:** 2

## Obligation Breakdown

| Obligation Tag | Findings |
| --- | ---: |
| `wcag-2.1-aa` | 5 |
| `multimedia-captions` | 1 |
| `multimedia-audio-description` | 1 |
| `perceivable` | 3 |
| `operable` | 1 |
| `understandable` | 0 |
| `robust` | 1 |
```

### JSON (`audit-report.json`)

```json
{
  "toolVersion": "0.1.0",
  "targetUrl": "https://staging.example.edu/",
  "pagesAudited": 2,
  "overallScore": 74,
  "totalAxeViolations": 3,
  "totalMediaIssues": 2,
  "byPriority": { "high": 3, "medium": 2, "low": 0 },
  "byObligation": {
    "wcag-2.1-aa": 5,
    "multimedia-captions": 1,
    "multimedia-audio-description": 1,
    "perceivable": 3,
    "operable": 1,
    "understandable": 0,
    "robust": 1
  }
}
```

---

## License

MIT License — Copyright (c) 2026 Nikita Kolyada. See [LICENSE](./LICENSE).

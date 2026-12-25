# Contributing to `edu-a11y-audit`

Thank you for helping improve automated accessibility and multimodal media auditing for higher education and public-sector websites.

## Development Setup

Requirements:
- Node.js 20+
- npm 10+

```bash
git clone https://github.com/mrsky1001/edu-a11y-audit.git
cd edu-a11y-audit
npm install
npx playwright install chromium
```

## Verification Checks

Before opening a pull request, please ensure all checks pass locally:

```bash
npm run lint
npm run typecheck
npm run build
npm test
```

## Guidelines

- Keep runtime checks (`src/**`) focused on technical WCAG 2.1 AA and multimodal media conformance tags.
- Add unit tests for pure logic (`tests/*.test.ts`) and integration coverage against local HTML fixtures for browser-level behavior.
- Never bypass SSRF protections in `src/crawler.ts`; local test fixtures must opt in explicitly via `--allow-local` / `allowLocal: true`.
- Follow the existing TypeScript strict mode and ESM `.js` import specifier conventions.

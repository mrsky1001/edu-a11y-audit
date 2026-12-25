import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { escapeHtml, formatHtmlReport, writeHtmlReport } from '../src/reporters/html.js';
import { formatJsonReport, writeJsonReport } from '../src/reporters/json.js';
import { formatMarkdownReport, writeMarkdownReport } from '../src/reporters/markdown.js';
import type { AuditSummary } from '../src/types.js';

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

function sampleSummary(): AuditSummary {
  return {
    toolVersion: '0.1.0',
    targetUrl: 'https://example.edu/',
    startedAt: '2026-12-25T10:00:00.000Z',
    completedAt: '2026-12-25T10:00:05.000Z',
    pagesAudited: 1,
    overallScore: 72,
    totalAxeViolations: 1,
    totalMediaIssues: 1,
    byPriority: { high: 2, medium: 0, low: 0 },
    byObligation: {
      'wcag-2.1-aa': 2,
      'multimedia-captions': 1,
      'multimedia-audio-description': 0,
      perceivable: 2,
      operable: 0,
      understandable: 0,
      robust: 0,
    },
    pages: [
      {
        url: 'https://example.edu/',
        title: 'Demo <script>alert(1)</script>',
        statusCode: 200,
        auditedAt: '2026-12-25T10:00:02.000Z',
        pageScore: 72,
        axeViolations: [
          {
            id: 'image-alt',
            impact: 'critical',
            description: 'Images must have alternate text | check',
            help: 'Provide alt text',
            helpUrl: 'javascript:alert(1)',
            wcagTags: ['wcag2a', 'wcag111'],
            obligations: ['wcag-2.1-aa', 'perceivable'],
            priority: 'high',
            nodes: [{ target: ['img'], html: '<img src="hero.png" onerror="alert(1)">' }],
          },
        ],
        mediaFindings: [
          {
            id: 'media-video-1-missing-captions',
            elementType: 'video',
            selector: '#lecture',
            issueType: 'missing-captions',
            severity: 'critical',
            priority: 'high',
            obligations: ['wcag-2.1-aa', 'multimedia-captions', 'perceivable'],
            message: 'Video element is missing captions.',
            recommendation: 'Add <track kind="captions" src="captions.vtt">.',
            snippet: '<video id="lecture"></video>',
          },
        ],
        mediaSummary: {
          videoCount: 1,
          audioCount: 0,
          iframeMediaCount: 0,
          issuesCount: 1,
        },
      },
    ],
  };
}

describe('reporters', () => {
  it('escapes HTML special characters', () => {
    expect(escapeHtml(`<a href="x">'&</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&lt;/a&gt;');
  });

  it('produces valid JSON, Markdown, and XSS-safe Light/Dark HTML without regulatory strings', () => {
    const summary = sampleSummary();

    const json = formatJsonReport(summary);
    expect(JSON.parse(json)).toEqual(summary);

    const md = formatMarkdownReport(summary);
    expect(md).toContain('# Accessibility & Multimodal Media Audit Report');
    expect(md).toContain('**72/100**');
    expect(md).toContain('`image-alt`');
    expect(md).toContain('`missing-captions`');

    const html = formatHtmlReport(summary);
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('href="javascript:alert(1)"');
    expect(html).toContain('href="#"');
    expect(html).toContain('id="themeToggle"');
    expect(html).toContain('prefers-color-scheme: dark');

    for (const rendered of [json, md, html]) {
      expect(rendered).not.toMatch(/28 CFR|89 FR|subpart H/i);
    }
  });

  it('writes JSON, Markdown, and HTML report files to outDir', async () => {
    const outDir = await mkdtemp(join(tmpdir(), 'edu-a11y-report-'));
    tempDirs.push(outDir);
    const summary = sampleSummary();

    const [jsonPath, mdPath, htmlPath] = await Promise.all([
      writeJsonReport(summary, outDir),
      writeMarkdownReport(summary, outDir),
      writeHtmlReport(summary, outDir),
    ]);

    expect(await readFile(jsonPath, 'utf8')).toContain('"overallScore": 72');
    expect(await readFile(mdPath, 'utf8')).toContain('Overall Score:');
    expect(await readFile(htmlPath, 'utf8')).toContain('edu-a11y-audit Report');
  });
});

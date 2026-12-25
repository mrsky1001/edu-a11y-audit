#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Command, CommanderError } from 'commander';
import { validateTargetUrl } from './crawler.js';
import { writeHtmlReport } from './reporters/html.js';
import { writeJsonReport } from './reporters/json.js';
import { writeMarkdownReport } from './reporters/markdown.js';
import { runAudit, TOOL_VERSION } from './runner.js';
import type { AuditOptions, OutputFormat } from './types.js';

const VALID_FORMATS = new Set<OutputFormat>(['json', 'html', 'md']);

export function parseFormats(raw: string): OutputFormat[] {
  const tokens = raw
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter((part) => part.length > 0);

  if (tokens.length === 0) {
    throw new Error('At least one output format must be specified (json, html, md).');
  }

  const unique: OutputFormat[] = [];
  for (const token of tokens) {
    if (!VALID_FORMATS.has(token as OutputFormat)) {
      throw new Error(
        `Invalid format "${token}". Allowed formats: json, html, md.`,
      );
    }
    if (!unique.includes(token as OutputFormat)) {
      unique.push(token as OutputFormat);
    }
  }
  return unique;
}

export function parsePositiveInt(raw: string, flagName: string): number {
  if (!/^\d+$/.test(raw.trim())) {
    throw new Error(`${flagName} must be an integer >= 1.`);
  }
  const value = Number.parseInt(raw.trim(), 10);
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error(`${flagName} must be an integer >= 1.`);
  }
  return value;
}

export function parseScoreThreshold(raw: string): number {
  const value = Number(raw.trim());
  if (!Number.isFinite(value) || value < 0 || value > 100) {
    throw new Error('--fail-under must be a number between 0 and 100.');
  }
  return value;
}

export async function runCli(argv: string[] = process.argv): Promise<number> {
  const program = new Command();

  program
    .name('edu-a11y-audit')
    .description(
      'WCAG 2.1 AA and multimodal media accessibility audit CLI for education and public-sector websites',
    )
    .version(TOOL_VERSION)
    .argument('<url>', 'Target entry URL to crawl and audit')
    .option(
      '--max-pages <N>',
      'Maximum number of same-origin pages to audit (integer >= 1)',
      '10',
    )
    .option('--sitemap <url>', 'Optional sitemap.xml URL for URL discovery')
    .option('--out <dir>', 'Output directory for reports', './a11y-report')
    .option(
      '--formats <list>',
      'Comma-separated subset of json,html,md',
      'json,html,md',
    )
    .option(
      '--fail-under <score>',
      'Exit with code 1 if overallScore < score (0-100)',
    )
    .option(
      '--allow-local',
      'Allow localhost/127.0.0.1 targets (link-local/metadata 169.254.x.x & fe80::/10 always blocked)',
      false,
    )
    .exitOverride();

  let parsedUrl: string;
  let opts: {
    maxPages: string;
    sitemap?: string;
    out: string;
    formats: string;
    failUnder?: string;
    allowLocal: boolean;
  };

  try {
    program.parse(argv);
    const args = program.args;
    if (!args[0]) {
      console.error('Error: Missing required <url> argument.');
      return 2;
    }
    parsedUrl = args[0];
    opts = program.opts();
  } catch (error) {
    if (error instanceof CommanderError) {
      return error.exitCode === 0 ? 0 : 2;
    }
    console.error(error instanceof Error ? error.message : String(error));
    return 2;
  }

  let auditOptions: AuditOptions;
  try {
    const allowLocal = Boolean(opts.allowLocal);
    const maxPages = parsePositiveInt(opts.maxPages, '--max-pages');
    const formats = parseFormats(opts.formats);
    const failUnder =
      opts.failUnder !== undefined
        ? parseScoreThreshold(opts.failUnder)
        : undefined;

    validateTargetUrl(parsedUrl, allowLocal);
    if (opts.sitemap) {
      validateTargetUrl(opts.sitemap, allowLocal);
    }

    auditOptions = {
      url: parsedUrl,
      maxPages,
      sitemapUrl: opts.sitemap,
      outDir: resolve(opts.out),
      formats,
      failUnder,
      allowLocal,
    };
  } catch (error) {
    console.error(
      `Invalid arguments: ${error instanceof Error ? error.message : String(error)}`,
    );
    return 2;
  }

  try {
    const summary = await runAudit(auditOptions);
    const writtenFiles: string[] = [];

    for (const format of auditOptions.formats) {
      if (format === 'json') {
        writtenFiles.push(await writeJsonReport(summary, auditOptions.outDir));
      } else if (format === 'html') {
        writtenFiles.push(await writeHtmlReport(summary, auditOptions.outDir));
      } else if (format === 'md') {
        writtenFiles.push(
          await writeMarkdownReport(summary, auditOptions.outDir),
        );
      }
    }

    console.log(
      [
        `edu-a11y-audit completed for ${summary.targetUrl}`,
        `PAGES_AUDITED: ${summary.pagesAudited}`,
        `AXE_VIOLATIONS: ${summary.totalAxeViolations}`,
        `MEDIA_ISSUES: ${summary.totalMediaIssues}`,
        `SCORE: ${summary.overallScore}`,
        `REPORTS: ${writtenFiles.join(', ')}`,
      ].join('\n'),
    );

    if (
      auditOptions.failUnder !== undefined &&
      summary.overallScore < auditOptions.failUnder
    ) {
      console.error(
        `Threshold check failed: overallScore (${summary.overallScore}) < fail-under (${auditOptions.failUnder}).`,
      );
      return 1;
    }

    return 0;
  } catch (error) {
    console.error(
      `Fatal audit error: ${error instanceof Error ? error.message : String(error)}`,
    );
    return 2;
  }
}

function isDirectEntry(): boolean {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  try {
    return import.meta.url === pathToFileURL(realpathSync(entry)).href;
  } catch {
    return false;
  }
}

if (isDirectEntry()) {
  runCli(process.argv).then((exitCode) => {
    process.exitCode = exitCode;
  });
}

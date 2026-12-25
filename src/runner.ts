import { AxeBuilder } from '@axe-core/playwright';
import { chromium } from 'playwright';
import { discoverUrls, validateTargetUrl } from './crawler.js';
import { auditMediaElements } from './media-audit.js';
import {
  ALL_OBLIGATION_TAGS,
  mapAxeTagsToObligations,
  mapImpactToPriority,
} from './obligations.js';
import { calculateOverallScore, calculatePageScore } from './scorer.js';
import type {
  AuditOptions,
  AuditSummary,
  AxeViolationFinding,
  ImpactSeverity,
  ObligationTag,
  PageAuditResult,
  PriorityLevel,
} from './types.js';

export const TOOL_VERSION = '0.1.0';

function normalizeImpact(impact: string | null | undefined): ImpactSeverity {
  if (
    impact === 'critical' ||
    impact === 'serious' ||
    impact === 'moderate' ||
    impact === 'minor'
  ) {
    return impact;
  }
  return 'moderate';
}

export function buildAuditSummary(params: {
  targetUrl: string;
  startedAt: string;
  completedAt: string;
  pages: PageAuditResult[];
}): AuditSummary {
  const byPriority: Record<PriorityLevel, number> = {
    high: 0,
    medium: 0,
    low: 0,
  };

  const byObligation = Object.fromEntries(
    ALL_OBLIGATION_TAGS.map((tag) => [tag, 0]),
  ) as Record<ObligationTag, number>;

  let totalAxeViolations = 0;
  let totalMediaIssues = 0;

  for (const page of params.pages) {
    totalAxeViolations += page.axeViolations.length;
    totalMediaIssues += page.mediaFindings.length;

    for (const violation of page.axeViolations) {
      byPriority[violation.priority] += 1;
      for (const tag of new Set(violation.obligations)) {
        byObligation[tag] += 1;
      }
    }

    for (const finding of page.mediaFindings) {
      byPriority[finding.priority] += 1;
      for (const tag of new Set(finding.obligations)) {
        byObligation[tag] += 1;
      }
    }
  }

  return {
    toolVersion: TOOL_VERSION,
    targetUrl: params.targetUrl,
    startedAt: params.startedAt,
    completedAt: params.completedAt,
    pagesAudited: params.pages.length,
    overallScore: calculateOverallScore(params.pages),
    totalAxeViolations,
    totalMediaIssues,
    byPriority,
    byObligation,
    pages: params.pages,
  };
}

export async function runAudit(options: AuditOptions): Promise<AuditSummary> {
  const allowLocal = Boolean(options.allowLocal);
  const timeoutMs = options.timeoutMs ?? 20000;

  validateTargetUrl(options.url, allowLocal);

  const startedAt = new Date().toISOString();
  const discovered = await discoverUrls({
    entryUrl: options.url,
    maxPages: options.maxPages,
    sitemapUrl: options.sitemapUrl,
    allowLocal,
    timeoutMs,
  });

  if (discovered.urls.length === 0) {
    throw new Error(`No auditable pages discovered at "${options.url}".`);
  }

  const executablePath = process.env.PLAYWRIGHT_EXECUTABLE_PATH?.trim();
  const browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
  });
  const pages: PageAuditResult[] = [];

  try {
    const context = await browser.newContext();
    const page = await context.newPage();

    for (let i = 0; i < discovered.urls.length; i += 1) {
      const targetUrl = discovered.urls[i];
      const isEntryPage = i === 0;

      try {
        const response = await page.goto(targetUrl, {
          waitUntil: 'domcontentloaded',
          timeout: timeoutMs,
        });

        const statusCode = response?.status() ?? 0;
        if (!response || statusCode >= 400 || statusCode === 0) {
          const message = `Failed to load "${targetUrl}" (HTTP ${statusCode})`;
          if (isEntryPage) {
            throw new Error(message);
          }
          console.warn(`[warn] Skipping secondary page: ${message}`);
          continue;
        }

        const axeResults = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze();

        const axeViolations: AxeViolationFinding[] = axeResults.violations.map(
          (violation) => {
            const impact = normalizeImpact(violation.impact);
            return {
              id: violation.id,
              impact,
              description: violation.description,
              help: violation.help,
              helpUrl: violation.helpUrl,
              wcagTags: violation.tags,
              obligations: mapAxeTagsToObligations(violation.tags),
              priority: mapImpactToPriority(impact),
              nodes: violation.nodes.map((node) => ({
                target: node.target.map((segment) => String(segment)),
                html: node.html,
                failureSummary: node.failureSummary,
              })),
            };
          },
        );

        const mediaAudit = await auditMediaElements(page);
        const title = await page.title();
        const pageScore = calculatePageScore(axeViolations, mediaAudit.findings);

        pages.push({
          url: page.url() || targetUrl,
          title: title || '(untitled)',
          statusCode,
          auditedAt: new Date().toISOString(),
          pageScore,
          axeViolations,
          mediaFindings: mediaAudit.findings,
          mediaSummary: mediaAudit.summary,
        });
      } catch (error) {
        if (isEntryPage) {
          throw error;
        }
        const reason = error instanceof Error ? error.message : String(error);
        console.warn(`[warn] Skipping secondary page "${targetUrl}": ${reason}`);
      }
    }
  } finally {
    await browser.close();
  }

  if (pages.length === 0) {
    throw new Error(`Audit completed with 0 audited pages for "${options.url}".`);
  }

  const completedAt = new Date().toISOString();
  return buildAuditSummary({
    targetUrl: discovered.canonicalEntryUrl,
    startedAt,
    completedAt,
    pages,
  });
}

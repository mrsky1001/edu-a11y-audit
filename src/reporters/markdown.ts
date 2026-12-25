import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { AuditSummary, PageAuditResult } from '../types.js';

function escapeMdCell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

function renderPageSection(page: PageAuditResult, index: number): string[] {
  const lines: string[] = [
    `### ${index + 1}. ${page.title || page.url}`,
    '',
    `- **URL:** ${page.url}`,
    `- **HTTP Status:** ${page.statusCode}`,
    `- **Page Score:** ${page.pageScore}/100`,
    `- **WCAG 2.1 AA Rule Violations:** ${page.axeViolations.length}`,
    `- **Media Summary:** ${page.mediaSummary.videoCount} video(s), ${page.mediaSummary.audioCount} audio(s), ${page.mediaSummary.iframeMediaCount} embedded media iframe(s), ${page.mediaSummary.issuesCount} media issue(s)`,
    '',
  ];

  if (page.axeViolations.length === 0 && page.mediaFindings.length === 0) {
    lines.push('No automated WCAG 2.1 AA or multimodal media issues detected on this page.', '');
    return lines;
  }

  if (page.axeViolations.length > 0) {
    lines.push('#### WCAG 2.1 AA Findings', '');
    lines.push('| Rule | Impact | Priority | Obligations | Nodes | Guidance |');
    lines.push('| --- | --- | --- | --- | --- | --- |');
    for (const violation of page.axeViolations) {
      const obligations = violation.obligations.join(', ') || 'wcag-2.1-aa';
      lines.push(
        `| \`${escapeMdCell(violation.id)}\` | ${violation.impact} | ${violation.priority} | ${escapeMdCell(obligations)} | ${violation.nodes.length} | ${escapeMdCell(violation.help)} ([docs](${violation.helpUrl})) |`,
      );
    }
    lines.push('');
  }

  if (page.mediaFindings.length > 0) {
    lines.push('#### Multimodal Media Findings', '');
    lines.push('| Element | Issue Type | Severity | Priority | Obligations | Selector | Recommendation |');
    lines.push('| --- | --- | --- | --- | --- | --- | --- |');
    for (const finding of page.mediaFindings) {
      lines.push(
        `| \`<${finding.elementType}>\` | \`${finding.issueType}\` | ${finding.severity} | ${finding.priority} | ${escapeMdCell(finding.obligations.join(', '))} | \`${escapeMdCell(finding.selector)}\` | ${escapeMdCell(finding.recommendation)} |`,
      );
    }
    lines.push('');
  }

  return lines;
}

export function formatMarkdownReport(summary: AuditSummary): string {
  const lines: string[] = [
    '# Accessibility & Multimodal Media Audit Report',
    '',
    `- **Target URL:** ${summary.targetUrl}`,
    `- **Tool Version:** ${summary.toolVersion}`,
    `- **Started:** ${summary.startedAt}`,
    `- **Completed:** ${summary.completedAt}`,
    `- **Pages Audited:** ${summary.pagesAudited}`,
    `- **Overall Score:** **${summary.overallScore}/100**`,
    `- **Total WCAG Rule Violations:** ${summary.totalAxeViolations}`,
    `- **Total Media Findings:** ${summary.totalMediaIssues}`,
    '',
    '## Priority Breakdown',
    '',
    '| Priority | Findings |',
    '| --- | ---: |',
    `| High | ${summary.byPriority.high} |`,
    `| Medium | ${summary.byPriority.medium} |`,
    `| Low | ${summary.byPriority.low} |`,
    '',
    '## Obligation Breakdown',
    '',
    '| Obligation Tag | Findings |',
    '| --- | ---: |',
  ];

  for (const [tag, count] of Object.entries(summary.byObligation)) {
    lines.push(`| \`${tag}\` | ${count} |`);
  }

  lines.push('', '## Page-by-Page Findings', '');

  summary.pages.forEach((page, index) => {
    lines.push(...renderPageSection(page, index));
  });

  lines.push(
    '---',
    '',
    '*Note: Automated checks identify detectable DOM, contrast, ARIA, and media track/transcript issues; manual keyboard and screen-reader testing remains essential for complete conformance verification.*',
    '',
  );

  return lines.join('\n');
}

export async function writeMarkdownReport(
  summary: AuditSummary,
  outDir: string,
): Promise<string> {
  await mkdir(outDir, { recursive: true });
  const filePath = join(outDir, 'audit-report.md');
  await writeFile(filePath, formatMarkdownReport(summary), 'utf8');
  return filePath;
}

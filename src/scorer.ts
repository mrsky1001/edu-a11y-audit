import type {
  AxeViolationFinding,
  ImpactSeverity,
  MediaCheckFinding,
  PageAuditResult,
} from './types.js';

const AXE_BASE_DEDUCTIONS: Record<ImpactSeverity, number> = {
  critical: 12,
  serious: 8,
  moderate: 4,
  minor: 2,
};

const MEDIA_DEDUCTIONS: Record<ImpactSeverity, number> = {
  critical: 10,
  serious: 7,
  moderate: 4,
  minor: 2,
};

export function calculatePageScore(
  axeViolations: AxeViolationFinding[],
  mediaFindings: MediaCheckFinding[],
): number {
  let totalDeductions = 0;

  for (const violation of axeViolations) {
    const base = AXE_BASE_DEDUCTIONS[violation.impact];
    const nodePenalty = Math.min(violation.nodes.length, 5) * 1;
    totalDeductions += base + nodePenalty;
  }

  for (const finding of mediaFindings) {
    totalDeductions += MEDIA_DEDUCTIONS[finding.severity];
  }

  return Math.max(0, Math.min(100, Math.round(100 - totalDeductions)));
}

export function calculateOverallScore(pages: PageAuditResult[]): number {
  if (pages.length === 0) {
    return 0;
  }
  const sum = pages.reduce((acc, page) => acc + page.pageScore, 0);
  return Math.round(sum / pages.length);
}

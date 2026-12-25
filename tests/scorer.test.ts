import { describe, expect, it } from 'vitest';
import { calculateOverallScore, calculatePageScore } from '../src/scorer.js';
import type { AxeViolationFinding, MediaCheckFinding, PageAuditResult } from '../src/types.js';

function makeAxe(impact: AxeViolationFinding['impact'], nodeCount: number): AxeViolationFinding {
  return {
    id: `rule-${impact}`,
    impact,
    description: 'desc',
    help: 'help',
    helpUrl: 'https://dequeuniversity.com/rules/axe',
    wcagTags: ['wcag21aa'],
    obligations: ['wcag-2.1-aa'],
    priority: impact === 'critical' || impact === 'serious' ? 'high' : impact === 'moderate' ? 'medium' : 'low',
    nodes: Array.from({ length: nodeCount }, (_, i) => ({
      target: [`#el-${i}`],
      html: `<div id="el-${i}"></div>`,
    })),
  };
}

function makeMedia(severity: MediaCheckFinding['severity']): MediaCheckFinding {
  return {
    id: `media-${severity}`,
    elementType: 'video',
    selector: '#v',
    issueType: 'missing-captions',
    severity,
    priority: 'high',
    obligations: ['wcag-2.1-aa', 'multimedia-captions'],
    message: 'msg',
    recommendation: 'rec',
  };
}

describe('calculatePageScore', () => {
  it('returns 100 when there are no violations or media findings', () => {
    expect(calculatePageScore([], [])).toBe(100);
  });

  it('deducts axe base + node penalty capped at 5 nodes and media deductions', () => {
    // critical axe (12) + capped 5 nodes = 17; serious media = 7 => 100 - 24 = 76
    expect(calculatePageScore([makeAxe('critical', 12)], [makeMedia('serious')])).toBe(76);
    // moderate axe (4) + 2 nodes = 6; minor media = 2 => 100 - 8 = 92
    expect(calculatePageScore([makeAxe('moderate', 2)], [makeMedia('minor')])).toBe(92);
  });

  it('clamps score at 0 for severe cumulative issues', () => {
    const many = Array.from({ length: 12 }, () => makeMedia('critical'));
    expect(calculatePageScore([], many)).toBe(0);
  });
});

describe('calculateOverallScore', () => {
  it('returns 0 when no pages are audited', () => {
    expect(calculateOverallScore([])).toBe(0);
  });

  it('returns the rounded mean across pages', () => {
    const page = (score: number): PageAuditResult => ({
      url: 'https://example.edu/',
      title: 'T',
      statusCode: 200,
      auditedAt: '2026-12-25T00:00:00.000Z',
      pageScore: score,
      axeViolations: [],
      mediaFindings: [],
      mediaSummary: { videoCount: 0, audioCount: 0, iframeMediaCount: 0, issuesCount: 0 },
    });

    expect(calculateOverallScore([page(100), page(65), page(70)])).toBe(78);
  });
});

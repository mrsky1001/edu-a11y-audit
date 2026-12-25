export {
  discoverUrls,
  extractSameOriginLinks,
  isAuditableHtmlUrl,
  parseSitemapIndexXml,
  parseSitemapXml,
  validateTargetUrl,
} from './crawler.js';
export type { DiscoverOptions, DiscoverResult } from './crawler.js';

export {
  ALL_OBLIGATION_TAGS,
  mapAxeTagsToObligations,
  mapImpactToPriority,
  mapMediaIssueToObligations,
} from './obligations.js';

export {
  analyzeMediaSnapshot,
  auditMediaElements,
  extractMediaSnapshot,
  isMediaIframeSrc,
} from './media-audit.js';
export type {
  AudioElementSnapshot,
  IframeMediaSnapshot,
  MediaAuditOutput,
  MediaDomSnapshot,
  VideoElementSnapshot,
} from './media-audit.js';

export { calculateOverallScore, calculatePageScore } from './scorer.js';

export { buildAuditSummary, runAudit, TOOL_VERSION } from './runner.js';

export { formatJsonReport, writeJsonReport } from './reporters/json.js';
export {
  formatMarkdownReport,
  writeMarkdownReport,
} from './reporters/markdown.js';
export {
  escapeHtml,
  formatHtmlReport,
  writeHtmlReport,
} from './reporters/html.js';

export type {
  AuditOptions,
  AuditSummary,
  AxeNodeSnippet,
  AxeViolationFinding,
  ImpactSeverity,
  MediaCheckFinding,
  ObligationTag,
  OutputFormat,
  PageAuditResult,
  PriorityLevel,
} from './types.js';

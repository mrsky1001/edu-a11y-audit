export type OutputFormat = 'json' | 'html' | 'md';

export type ObligationTag =
  | 'wcag-2.1-aa'
  | 'multimedia-captions'
  | 'multimedia-audio-description'
  | 'perceivable'
  | 'operable'
  | 'understandable'
  | 'robust';

export type PriorityLevel = 'high' | 'medium' | 'low';
export type ImpactSeverity = 'critical' | 'serious' | 'moderate' | 'minor';

export interface AuditOptions {
  url: string;
  maxPages: number;
  sitemapUrl?: string;
  outDir: string;
  formats: OutputFormat[];
  failUnder?: number;
  timeoutMs?: number;
  allowLocal?: boolean;
}

export interface MediaCheckFinding {
  id: string;
  elementType: 'video' | 'audio' | 'iframe';
  selector: string;
  issueType:
    | 'missing-captions'
    | 'missing-audio-description'
    | 'missing-transcript'
    | 'inaccessible-controls'
    | 'autoplay-without-controls';
  severity: ImpactSeverity;
  priority: PriorityLevel;
  obligations: ObligationTag[];
  message: string;
  recommendation: string;
  snippet?: string;
}

export interface AxeNodeSnippet {
  target: string[];
  html: string;
  failureSummary?: string;
}

export interface AxeViolationFinding {
  id: string;
  impact: ImpactSeverity;
  description: string;
  help: string;
  helpUrl: string;
  wcagTags: string[];
  obligations: ObligationTag[];
  priority: PriorityLevel;
  nodes: AxeNodeSnippet[];
}

export interface PageAuditResult {
  url: string;
  title: string;
  statusCode: number;
  auditedAt: string;
  pageScore: number;
  axeViolations: AxeViolationFinding[];
  mediaFindings: MediaCheckFinding[];
  mediaSummary: {
    videoCount: number;
    audioCount: number;
    iframeMediaCount: number;
    issuesCount: number;
  };
}

export interface AuditSummary {
  toolVersion: string;
  targetUrl: string;
  startedAt: string;
  completedAt: string;
  pagesAudited: number;
  overallScore: number;
  totalAxeViolations: number;
  totalMediaIssues: number;
  byPriority: Record<PriorityLevel, number>;
  byObligation: Record<ObligationTag, number>;
  pages: PageAuditResult[];
}

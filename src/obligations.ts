import type {
  ImpactSeverity,
  MediaCheckFinding,
  ObligationTag,
  PriorityLevel,
} from './types.js';

export const ALL_OBLIGATION_TAGS: readonly ObligationTag[] = [
  'wcag-2.1-aa',
  'multimedia-captions',
  'multimedia-audio-description',
  'perceivable',
  'operable',
  'understandable',
  'robust',
] as const;

export function mapImpactToPriority(impact: ImpactSeverity): PriorityLevel {
  switch (impact) {
    case 'critical':
    case 'serious':
      return 'high';
    case 'moderate':
      return 'medium';
    case 'minor':
      return 'low';
  }
}

export function mapAxeTagsToObligations(tags: string[]): ObligationTag[] {
  const obligations = new Set<ObligationTag>();
  const normalizedTags = tags.map((tag) => tag.trim().toLowerCase());

  if (
    normalizedTags.some(
      (tag) =>
        tag === 'wcag2a' ||
        tag === 'wcag2aa' ||
        tag === 'wcag21a' ||
        tag === 'wcag21aa',
    )
  ) {
    obligations.add('wcag-2.1-aa');
  }

  for (const tag of normalizedTags) {
    const match = /^wcag([1-4])\d{2,3}$/.exec(tag);
    if (!match) {
      continue;
    }
    switch (match[1]) {
      case '1':
        obligations.add('perceivable');
        break;
      case '2':
        obligations.add('operable');
        break;
      case '3':
        obligations.add('understandable');
        break;
      case '4':
        obligations.add('robust');
        break;
    }
  }

  return Array.from(obligations);
}

export function mapMediaIssueToObligations(
  issueType: MediaCheckFinding['issueType'],
): ObligationTag[] {
  switch (issueType) {
    case 'missing-captions':
      return ['wcag-2.1-aa', 'multimedia-captions', 'perceivable'];
    case 'missing-audio-description':
      return ['wcag-2.1-aa', 'multimedia-audio-description', 'perceivable'];
    case 'missing-transcript':
      return ['wcag-2.1-aa', 'multimedia-captions', 'perceivable'];
    case 'inaccessible-controls':
    case 'autoplay-without-controls':
      return ['wcag-2.1-aa', 'operable', 'robust'];
  }
}

import { describe, expect, it } from 'vitest';
import {
  ALL_OBLIGATION_TAGS,
  mapAxeTagsToObligations,
  mapImpactToPriority,
  mapMediaIssueToObligations,
} from '../src/obligations.js';

describe('ALL_OBLIGATION_TAGS', () => {
  it('contains all expected unique obligation tags', () => {
    expect(ALL_OBLIGATION_TAGS).toEqual([
      'wcag-2.1-aa',
      'multimedia-captions',
      'multimedia-audio-description',
      'perceivable',
      'operable',
      'understandable',
      'robust',
    ]);
  });
});

describe('mapImpactToPriority', () => {
  it('maps critical and serious to high, moderate to medium, minor to low', () => {
    expect(mapImpactToPriority('critical')).toBe('high');
    expect(mapImpactToPriority('serious')).toBe('high');
    expect(mapImpactToPriority('moderate')).toBe('medium');
    expect(mapImpactToPriority('minor')).toBe('low');
  });
});

describe('mapAxeTagsToObligations', () => {
  it('maps WCAG level and POUR principle tags cleanly without duplicates', () => {
    expect(
      mapAxeTagsToObligations(['wcag2a', 'WCAG21AA', 'wcag111', 'wcag143', 'wcag244']),
    ).toEqual(['wcag-2.1-aa', 'perceivable', 'operable']);
    expect(mapAxeTagsToObligations(['wcag332', 'wcag412'])).toEqual([
      'understandable',
      'robust',
    ]);
  });

  it('returns an empty array for non-WCAG tags', () => {
    expect(mapAxeTagsToObligations(['best-practice', 'experimental'])).toEqual([]);
  });
});

describe('mapMediaIssueToObligations', () => {
  it('maps each multimodal media issue type to expected tags', () => {
    expect(mapMediaIssueToObligations('missing-captions')).toEqual([
      'wcag-2.1-aa',
      'multimedia-captions',
      'perceivable',
    ]);
    expect(mapMediaIssueToObligations('missing-audio-description')).toEqual([
      'wcag-2.1-aa',
      'multimedia-audio-description',
      'perceivable',
    ]);
    expect(mapMediaIssueToObligations('missing-transcript')).toEqual([
      'wcag-2.1-aa',
      'multimedia-captions',
      'perceivable',
    ]);
    expect(mapMediaIssueToObligations('inaccessible-controls')).toEqual([
      'wcag-2.1-aa',
      'operable',
      'robust',
    ]);
    expect(mapMediaIssueToObligations('autoplay-without-controls')).toEqual([
      'wcag-2.1-aa',
      'operable',
      'robust',
    ]);
  });
});

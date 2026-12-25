import { describe, expect, it } from 'vitest';
import { analyzeMediaSnapshot, isMediaIframeSrc } from '../src/media-audit.js';

describe('isMediaIframeSrc', () => {
  it('matches known educational and media embed hosts', () => {
    expect(isMediaIframeSrc('https://www.youtube.com/embed/abc123')).toBe(true);
    expect(isMediaIframeSrc('https://www.youtube-nocookie.com/embed/xyz')).toBe(true);
    expect(isMediaIframeSrc('https://player.vimeo.com/video/123456')).toBe(true);
    expect(isMediaIframeSrc('https://university.kaltura.com/p/100/sp/10000/embedIframeJs')).toBe(true);
    expect(isMediaIframeSrc('https://campus.hosted.panopto.com/Panopto/Pages/Embed.aspx')).toBe(true);
    expect(isMediaIframeSrc('https://w.soundcloud.com/player/?url=123')).toBe(true);
  });

  it('ignores non-media iframes', () => {
    expect(isMediaIframeSrc('https://maps.example.edu/campus')).toBe(false);
    expect(isMediaIframeSrc('https://calendar.example.edu/events')).toBe(false);
  });
});

describe('analyzeMediaSnapshot', () => {
  it('flags missing captions, audio description, and controls on video', () => {
    const output = analyzeMediaSnapshot({
      videos: [
        {
          selector: '#hero-video',
          hasControls: false,
          autoplay: false,
          muted: false,
          hasCaptionTrack: false,
          hasDescriptionTrack: false,
        },
      ],
      audios: [],
      iframes: [],
    });

    expect(output.summary).toEqual({
      videoCount: 1,
      audioCount: 0,
      iframeMediaCount: 0,
      issuesCount: 3,
    });
    expect(output.findings.map((f) => f.issueType)).toEqual([
      'missing-captions',
      'missing-audio-description',
      'inaccessible-controls',
    ]);
  });

  it('flags unmuted autoplay video without controls as autoplay-without-controls', () => {
    const output = analyzeMediaSnapshot({
      videos: [
        {
          selector: '#promo',
          hasControls: false,
          autoplay: true,
          muted: false,
          hasCaptionTrack: true,
          hasDescriptionTrack: true,
        },
      ],
      audios: [],
      iframes: [],
    });

    expect(output.findings).toHaveLength(1);
    expect(output.findings[0]?.issueType).toBe('autoplay-without-controls');
  });

  it('passes compliant muted autoplay video with captions, descriptions, and custom controls', () => {
    const output = analyzeMediaSnapshot({
      videos: [
        {
          selector: '#bg-loop',
          hasControls: false,
          hasCustomAccessibleControls: true,
          autoplay: true,
          muted: true,
          hasCaptionTrack: true,
          hasDescriptionTrack: true,
        },
      ],
      audios: [],
      iframes: [],
    });

    expect(output.findings).toEqual([]);
  });

  it('flags audio lacking transcript, controls, or accessible label, and honors page transcript link', () => {
    const failing = analyzeMediaSnapshot({
      videos: [],
      audios: [
        {
          selector: '#podcast-1',
          hasControls: false,
          hasAccessibleLabel: false,
          hasTranscript: false,
        },
      ],
      iframes: [],
    });
    expect(failing.findings.map((f) => f.issueType)).toEqual([
      'missing-transcript',
      'inaccessible-controls',
    ]);

    const passing = analyzeMediaSnapshot({
      videos: [],
      audios: [
        {
          selector: '#podcast-2',
          hasControls: true,
          hasAccessibleLabel: true,
          hasTranscript: false,
        },
      ],
      iframes: [],
      hasPageTranscriptLink: true,
    });
    expect(passing.findings).toEqual([]);
  });

  it('audits media iframes and ignores non-media iframes', () => {
    const output = analyzeMediaSnapshot({
      videos: [],
      audios: [],
      iframes: [
        {
          selector: '#yt',
          src: 'https://www.youtube.com/embed/demo123',
          title: '   ',
          hasTranscript: false,
        },
        {
          selector: '#map',
          src: 'https://maps.example.edu/embed',
          title: '',
          hasTranscript: false,
        },
        {
          selector: '#vimeo-ok',
          src: 'https://player.vimeo.com/video/987',
          title: 'Campus Tour Video',
          hasTranscript: true,
        },
      ],
    });

    expect(output.summary.iframeMediaCount).toBe(2);
    expect(output.findings.map((f) => f.issueType)).toEqual([
      'inaccessible-controls',
      'missing-transcript',
    ]);
    expect(output.findings[0]?.selector).toBe('#yt');
  });
});

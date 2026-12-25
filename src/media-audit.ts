import type { Page } from 'playwright';
import {
  mapImpactToPriority,
  mapMediaIssueToObligations,
} from './obligations.js';
import type {
  ImpactSeverity,
  MediaCheckFinding,
  PageAuditResult,
} from './types.js';

export interface VideoElementSnapshot {
  selector: string;
  snippet?: string;
  hasControls: boolean;
  hasCustomAccessibleControls?: boolean;
  autoplay: boolean;
  muted: boolean;
  hasCaptionTrack: boolean;
  hasDescriptionTrack: boolean;
}

export interface AudioElementSnapshot {
  selector: string;
  snippet?: string;
  hasControls: boolean;
  hasCustomAccessibleControls?: boolean;
  hasAccessibleLabel: boolean;
  hasTranscript: boolean;
}

export interface IframeMediaSnapshot {
  selector: string;
  snippet?: string;
  src: string;
  title: string;
  hasTranscript: boolean;
}

export interface MediaDomSnapshot {
  videos: VideoElementSnapshot[];
  audios: AudioElementSnapshot[];
  iframes: IframeMediaSnapshot[];
  hasPageTranscriptLink?: boolean;
}

export interface MediaAuditOutput {
  findings: MediaCheckFinding[];
  summary: PageAuditResult['mediaSummary'];
}

const MEDIA_IFRAME_REGEX =
  /youtube\.com|youtube-nocookie\.com|youtu\.be|vimeo\.com|kaltura|panopto|wistia|soundcloud\.com|spotify\.com|(?:^|[/?#._-])(audio|video|media[-_]?player)(?:[/?#._-]|$)/i;

export function isMediaIframeSrc(src: string): boolean {
  return MEDIA_IFRAME_REGEX.test(src.trim());
}

function buildFinding(params: {
  id: string;
  elementType: MediaCheckFinding['elementType'];
  selector: string;
  issueType: MediaCheckFinding['issueType'];
  severity: ImpactSeverity;
  message: string;
  recommendation: string;
  snippet?: string;
}): MediaCheckFinding {
  return {
    id: params.id,
    elementType: params.elementType,
    selector: params.selector,
    issueType: params.issueType,
    severity: params.severity,
    priority: mapImpactToPriority(params.severity),
    obligations: mapMediaIssueToObligations(params.issueType),
    message: params.message,
    recommendation: params.recommendation,
    snippet: params.snippet,
  };
}

export function analyzeMediaSnapshot(snapshot: MediaDomSnapshot): MediaAuditOutput {
  const findings: MediaCheckFinding[] = [];
  const hasPageTranscript = Boolean(snapshot.hasPageTranscriptLink);

  snapshot.videos.forEach((video, index) => {
    const idx = index + 1;

    if (!video.hasCaptionTrack) {
      findings.push(
        buildFinding({
          id: `media-video-${idx}-missing-captions`,
          elementType: 'video',
          selector: video.selector,
          issueType: 'missing-captions',
          severity: 'critical',
          message:
            'Video element is missing a <track kind="captions"> or <track kind="subtitles"> element with a valid src attribute.',
          recommendation:
            'Add a synchronized <track kind="captions" src="..." srclang="en" label="English captions"> element inside the <video> tag.',
          snippet: video.snippet,
        }),
      );
    }

    if (!video.hasDescriptionTrack) {
      findings.push(
        buildFinding({
          id: `media-video-${idx}-missing-audio-description`,
          elementType: 'video',
          selector: video.selector,
          issueType: 'missing-audio-description',
          severity: 'serious',
          message:
            'Video element is missing a <track kind="descriptions"> element with a valid src attribute for audio description.',
          recommendation:
            'Provide an audio description track via <track kind="descriptions" src="..." srclang="en"> or offer an audio-described video alternative.',
          snippet: video.snippet,
        }),
      );
    }

    const hasControls =
      video.hasControls || Boolean(video.hasCustomAccessibleControls);

    if (video.autoplay && (!video.muted || !hasControls)) {
      findings.push(
        buildFinding({
          id: `media-video-${idx}-autoplay-without-controls`,
          elementType: 'video',
          selector: video.selector,
          issueType: 'autoplay-without-controls',
          severity: 'serious',
          message:
            'Video element autoplays with sound or lacks user-accessible pause/stop controls.',
          recommendation:
            'Remove autoplay (or ensure muted when decorative) and expose native controls or keyboard-accessible pause/mute controls.',
          snippet: video.snippet,
        }),
      );
    } else if (!hasControls) {
      findings.push(
        buildFinding({
          id: `media-video-${idx}-inaccessible-controls`,
          elementType: 'video',
          selector: video.selector,
          issueType: 'inaccessible-controls',
          severity: 'serious',
          message:
            'Video element lacks the native controls attribute and has no detectable accessible custom player controls.',
          recommendation:
            'Add the native controls attribute or wrap the player in keyboard-focusable, ARIA-labeled play/pause/volume buttons.',
          snippet: video.snippet,
        }),
      );
    }
  });

  snapshot.audios.forEach((audio, index) => {
    const idx = index + 1;
    const hasTranscript = audio.hasTranscript || hasPageTranscript;

    if (!hasTranscript) {
      findings.push(
        buildFinding({
          id: `media-audio-${idx}-missing-transcript`,
          elementType: 'audio',
          selector: audio.selector,
          issueType: 'missing-transcript',
          severity: 'serious',
          message:
            'Audio element has no associated transcript via aria-describedby, adjacent <details>/transcript container, or page transcript link.',
          recommendation:
            'Provide a full text transcript linked via aria-describedby, a collapsible <details> block, or an explicit transcript link adjacent to the player.',
          snippet: audio.snippet,
        }),
      );
    }

    const hasControls =
      audio.hasControls || Boolean(audio.hasCustomAccessibleControls);

    if (!hasControls || !audio.hasAccessibleLabel) {
      findings.push(
        buildFinding({
          id: `media-audio-${idx}-inaccessible-controls`,
          elementType: 'audio',
          selector: audio.selector,
          issueType: 'inaccessible-controls',
          severity: 'moderate',
          message: !hasControls
            ? 'Audio element lacks native controls or accessible custom controls.'
            : 'Audio element lacks an accessible label (aria-label, aria-labelledby, or figure figcaption).',
          recommendation:
            'Ensure the <audio> element includes controls and a descriptive aria-label, aria-labelledby, or <figure><figcaption> context.',
          snippet: audio.snippet,
        }),
      );
    }
  });

  const mediaIframes = snapshot.iframes.filter((iframe) =>
    isMediaIframeSrc(iframe.src),
  );

  mediaIframes.forEach((iframe, index) => {
    const idx = index + 1;
    if (!iframe.title || iframe.title.trim().length === 0) {
      findings.push(
        buildFinding({
          id: `media-iframe-${idx}-inaccessible-controls`,
          elementType: 'iframe',
          selector: iframe.selector,
          issueType: 'inaccessible-controls',
          severity: 'serious',
          message:
            'Embedded media iframe is missing a descriptive non-empty title attribute for screen reader navigation.',
          recommendation:
            'Add a concise, descriptive title attribute (e.g., title="Lecture 1: Accessibility Fundamentals video player") to the <iframe>.',
          snippet: iframe.snippet,
        }),
      );
    }

    const hasTranscript = iframe.hasTranscript || hasPageTranscript;
    if (!hasTranscript) {
      findings.push(
        buildFinding({
          id: `media-iframe-${idx}-missing-transcript`,
          elementType: 'iframe',
          selector: iframe.selector,
          issueType: 'missing-transcript',
          severity: 'moderate',
          message:
            'Embedded media iframe has no nearby or page-level transcript association.',
          recommendation:
            'Include a link to a text transcript or a <details> transcript container near the embedded media player.',
          snippet: iframe.snippet,
        }),
      );
    }
  });

  return {
    findings,
    summary: {
      videoCount: snapshot.videos.length,
      audioCount: snapshot.audios.length,
      iframeMediaCount: mediaIframes.length,
      issuesCount: findings.length,
    },
  };
}

export async function extractMediaSnapshot(page: Page): Promise<MediaDomSnapshot> {
  return page.evaluate(() => {
    const buildSelector = (el: Element): string => {
      const id = el.getAttribute('id');
      if (id && /^[a-zA-Z_-][\w-]*$/.test(id)) {
        return `#${id}`;
      }
      const tag = el.tagName.toLowerCase();
      const parent = el.parentElement;
      if (!parent) {
        return tag;
      }
      const siblings = Array.from(parent.children).filter(
        (child) => child.tagName === el.tagName,
      );
      if (siblings.length === 1) {
        return `${parent.tagName.toLowerCase()} > ${tag}`;
      }
      const pos = siblings.indexOf(el) + 1;
      return `${parent.tagName.toLowerCase()} > ${tag}:nth-of-type(${pos})`;
    };

    const truncateHtml = (el: Element): string => {
      const html = el.outerHTML.replace(/\s+/g, ' ').trim();
      return html.length > 240 ? `${html.slice(0, 237)}...` : html;
    };

    const hasNonEmptyIdsText = (idsAttr: string | null): boolean => {
      if (!idsAttr) return false;
      const ids = idsAttr.trim().split(/\s+/);
      return ids.some((id) => {
        const ref = document.getElementById(id);
        return Boolean(ref && ref.textContent && ref.textContent.trim().length > 0);
      });
    };

    const hasCustomControls = (el: Element): boolean => {
      const wrapper = el.closest(
        '[role="region"], [class*="player" i], [class*="video" i], [class*="audio" i], figure',
      );
      if (!wrapper) return false;
      const controls = wrapper.querySelectorAll('button, [role="button"]');
      return Array.from(controls).some((btn) => {
        const label =
          btn.getAttribute('aria-label') ||
          btn.textContent ||
          btn.getAttribute('title') ||
          '';
        return label.trim().length > 0;
      });
    };

    const hasLocalTranscript = (el: Element): boolean => {
      if (hasNonEmptyIdsText(el.getAttribute('aria-describedby'))) {
        return true;
      }

      const checkContainer = (container: Element | null): boolean => {
        if (!container) return false;
        if (
          container.matches(
            'details, [class*="transcript" i], [id*="transcript" i]',
          )
        ) {
          return true;
        }
        return Boolean(
          container.querySelector(
            'details, [class*="transcript" i], [id*="transcript" i], a[href*="transcript" i]',
          ),
        );
      };

      if (
        checkContainer(el.nextElementSibling) ||
        checkContainer(el.previousElementSibling)
      ) {
        return true;
      }

      const parent = el.parentElement;
      if (checkContainer(parent)) {
        return true;
      }

      const figure = el.closest('figure, section, article, div');
      if (figure && figure !== document.body && checkContainer(figure)) {
        return true;
      }

      return false;
    };

    const hasPageTranscriptLink = Array.from(document.querySelectorAll('a')).some(
      (anchor) => {
        const href = (anchor.getAttribute('href') || '').toLowerCase();
        const text = (anchor.textContent || '').toLowerCase();
        return href.includes('transcript') || /\btranscript\b/.test(text);
      },
    );

    const videos = Array.from(document.querySelectorAll('video')).map((video) => {
      const tracks = Array.from(video.querySelectorAll('track'));
      const hasCaptionTrack = tracks.some((track) => {
        const kind = (track.getAttribute('kind') || '').trim().toLowerCase();
        const src = (track.getAttribute('src') || '').trim();
        return (kind === 'captions' || kind === 'subtitles') && src.length > 0;
      });
      const hasDescriptionTrack = tracks.some((track) => {
        const kind = (track.getAttribute('kind') || '').trim().toLowerCase();
        const src = (track.getAttribute('src') || '').trim();
        return kind === 'descriptions' && src.length > 0;
      });

      return {
        selector: buildSelector(video),
        snippet: truncateHtml(video),
        hasControls: video.hasAttribute('controls'),
        hasCustomAccessibleControls: hasCustomControls(video),
        autoplay: video.hasAttribute('autoplay'),
        muted: video.hasAttribute('muted'),
        hasCaptionTrack,
        hasDescriptionTrack,
      };
    });

    const audios = Array.from(document.querySelectorAll('audio')).map((audio) => {
      const ariaLabel = (audio.getAttribute('aria-label') || '').trim();
      const hasLabelledBy = hasNonEmptyIdsText(
        audio.getAttribute('aria-labelledby'),
      );
      const figCaption = audio.closest('figure')?.querySelector('figcaption');
      const hasFigCaption = Boolean(
        figCaption && figCaption.textContent && figCaption.textContent.trim().length > 0,
      );

      return {
        selector: buildSelector(audio),
        snippet: truncateHtml(audio),
        hasControls: audio.hasAttribute('controls'),
        hasCustomAccessibleControls: hasCustomControls(audio),
        hasAccessibleLabel: ariaLabel.length > 0 || hasLabelledBy || hasFigCaption,
        hasTranscript: hasLocalTranscript(audio),
      };
    });

    const iframes = Array.from(document.querySelectorAll('iframe')).map((iframe) => ({
      selector: buildSelector(iframe),
      snippet: truncateHtml(iframe),
      src: iframe.getAttribute('src') || '',
      title: iframe.getAttribute('title') || '',
      hasTranscript: hasLocalTranscript(iframe),
    }));

    return {
      videos,
      audios,
      iframes,
      hasPageTranscriptLink,
    };
  });
}

export async function auditMediaElements(page: Page): Promise<MediaAuditOutput> {
  const snapshot = await extractMediaSnapshot(page);
  return analyzeMediaSnapshot(snapshot);
}

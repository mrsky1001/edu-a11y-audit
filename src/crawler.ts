import { isIPv4, isIPv6 } from 'node:net';

const NON_HTML_EXTENSIONS = new Set([
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.zip',
  '.tar',
  '.gz',
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.svg',
  '.webp',
  '.mp3',
  '.mp4',
  '.wav',
  '.avi',
  '.mov',
  '.css',
  '.js',
  '.json',
  '.xml',
]);

function parseIPv4Octets(ip: string): [number, number, number, number] | null {
  if (!isIPv4(ip)) {
    return null;
  }
  const parts = ip.split('.').map((part) => Number.parseInt(part, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return null;
  }
  return [parts[0], parts[1], parts[2], parts[3]];
}

function expandIPv6Words(rawIp: string): number[] | null {
  const ip = rawIp.split('%')[0]?.toLowerCase() ?? '';
  if (!isIPv6(ip)) {
    return null;
  }

  const doubleColonParts = ip.split('::');
  if (doubleColonParts.length > 2) {
    return null;
  }

  const parseSide = (side: string): number[] | null => {
    if (!side) {
      return [];
    }
    const tokens = side.split(':');
    const words: number[] = [];
    for (let i = 0; i < tokens.length; i += 1) {
      const token = tokens[i];
      if (token.includes('.')) {
        if (i !== tokens.length - 1) {
          return null;
        }
        const octets = parseIPv4Octets(token);
        if (!octets) {
          return null;
        }
        words.push((octets[0] << 8) | octets[1], (octets[2] << 8) | octets[3]);
      } else {
        const val = Number.parseInt(token, 16);
        if (Number.isNaN(val) || val < 0 || val > 0xffff) {
          return null;
        }
        words.push(val);
      }
    }
    return words;
  };

  if (doubleColonParts.length === 1) {
    const words = parseSide(doubleColonParts[0]);
    return words && words.length === 8 ? words : null;
  }

  const left = parseSide(doubleColonParts[0]);
  const right = parseSide(doubleColonParts[1]);
  if (!left || !right) {
    return null;
  }
  const missing = 8 - (left.length + right.length);
  if (missing < 1) {
    return null;
  }
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function extractMappedIPv4FromIPv6(words: number[]): [number, number, number, number] | null {
  const isV4Mapped =
    words[0] === 0 &&
    words[1] === 0 &&
    words[2] === 0 &&
    words[3] === 0 &&
    words[4] === 0 &&
    words[5] === 0xffff;

  const isV4Compatible =
    words[0] === 0 &&
    words[1] === 0 &&
    words[2] === 0 &&
    words[3] === 0 &&
    words[4] === 0 &&
    words[5] === 0 &&
    !(words[6] === 0 && words[7] <= 1);

  if (!isV4Mapped && !isV4Compatible) {
    return null;
  }

  return [
    (words[6] >> 8) & 0xff,
    words[6] & 0xff,
    (words[7] >> 8) & 0xff,
    words[7] & 0xff,
  ];
}

function isLinkLocalIPv4(octets: [number, number, number, number]): boolean {
  return octets[0] === 169 && octets[1] === 254;
}

function isPrivateOrLoopbackIPv4(octets: [number, number, number, number]): boolean {
  if (octets[0] === 127) return true; // 127.0.0.0/8
  if (octets[0] === 10) return true; // 10.0.0.0/8
  if (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) return true; // 172.16.0.0/12
  if (octets[0] === 192 && octets[1] === 168) return true; // 192.168.0.0/16
  if (octets[0] === 0) return true; // 0.0.0.0/8
  return false;
}

function normalizeHost(hostname: string): string {
  return hostname.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
}

function isAlwaysBlockedHost(host: string): boolean {
  if (host === 'metadata.google.internal' || host.endsWith('.metadata.google.internal')) {
    return true;
  }

  const ipv4 = parseIPv4Octets(host);
  if (ipv4) {
    return isLinkLocalIPv4(ipv4);
  }

  const ipv6Words = expandIPv6Words(host);
  if (ipv6Words) {
    if ((ipv6Words[0] & 0xffc0) === 0xfe80) {
      return true; // fe80::/10 link-local
    }
    const mapped = extractMappedIPv4FromIPv6(ipv6Words);
    if (mapped && isLinkLocalIPv4(mapped)) {
      return true;
    }
  }

  return false;
}

function isLocalOrPrivateHost(host: string): boolean {
  if (host === 'localhost' || host.endsWith('.localhost')) {
    return true;
  }

  const ipv4 = parseIPv4Octets(host);
  if (ipv4) {
    return isPrivateOrLoopbackIPv4(ipv4);
  }

  const ipv6Words = expandIPv6Words(host);
  if (ipv6Words) {
    const isLoopback =
      ipv6Words[0] === 0 &&
      ipv6Words[1] === 0 &&
      ipv6Words[2] === 0 &&
      ipv6Words[3] === 0 &&
      ipv6Words[4] === 0 &&
      ipv6Words[5] === 0 &&
      ipv6Words[6] === 0 &&
      ipv6Words[7] === 1;
    const isUnspecified = ipv6Words.every((word) => word === 0);
    const isUniqueLocal = (ipv6Words[0] & 0xfe00) === 0xfc00; // fc00::/7

    if (isLoopback || isUnspecified || isUniqueLocal) {
      return true;
    }

    const mapped = extractMappedIPv4FromIPv6(ipv6Words);
    if (mapped && isPrivateOrLoopbackIPv4(mapped)) {
      return true;
    }
  }

  return false;
}

export function validateTargetUrl(rawUrl: string, allowLocal = false): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid URL: "${rawUrl}"`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(
      `Unsupported URL protocol "${parsed.protocol}". Only http: and https: are allowed.`,
    );
  }

  if (parsed.username || parsed.password) {
    throw new Error('URLs containing embedded credentials are not allowed.');
  }

  const host = normalizeHost(parsed.hostname);
  if (!host) {
    throw new Error(`URL is missing a valid hostname: "${rawUrl}"`);
  }

  if (isAlwaysBlockedHost(host)) {
    throw new Error(
      `Blocked link-local or cloud metadata target "${host}".`,
    );
  }

  if (!allowLocal && isLocalOrPrivateHost(host)) {
    throw new Error(
      `Blocked local or private network target "${host}". Pass --allow-local to audit localhost or private targets.`,
    );
  }

  return parsed;
}

export function isAuditableHtmlUrl(url: URL): boolean {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return false;
  }

  const pathname = url.pathname.toLowerCase();
  const lastSegment = pathname.split('/').pop() ?? '';
  const dotIndex = lastSegment.lastIndexOf('.');
  if (dotIndex <= 0) {
    return true;
  }
  const ext = lastSegment.slice(dotIndex);
  return !NON_HTML_EXTENSIONS.has(ext);
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function extractLocValues(xmlText: string): string[] {
  const results: string[] = [];
  const locRegex = /<loc\b[^>]*>([\s\S]*?)<\/loc>/gi;
  let match: RegExpExecArray | null;

  while ((match = locRegex.exec(xmlText)) !== null) {
    let rawValue = match[1].trim();
    const cdataMatch = /^<!\[CDATA\[([\s\S]*?)\]\]>$/i.exec(rawValue);
    if (cdataMatch) {
      rawValue = cdataMatch[1];
    } else {
      rawValue = decodeXmlEntities(rawValue);
    }
    const cleaned = rawValue.trim();
    if (cleaned) {
      results.push(cleaned);
    }
  }

  return results;
}

function normalizeUrlWithoutHash(url: URL): string {
  const copy = new URL(url.href);
  copy.hash = '';
  return copy.href;
}

export function parseSitemapXml(
  xmlText: string,
  rootOrigin: string,
  maxPages: number,
): string[] {
  if (maxPages <= 0) {
    return [];
  }

  if (/<sitemapindex\b/i.test(xmlText) && !/<urlset\b/i.test(xmlText)) {
    return [];
  }

  const locs = extractLocValues(xmlText);
  const seen = new Set<string>();
  const urls: string[] = [];

  for (const loc of locs) {
    if (urls.length >= maxPages) {
      break;
    }

    let parsed: URL;
    try {
      parsed = new URL(loc);
    } catch {
      continue;
    }

    if (parsed.origin !== rootOrigin) {
      continue;
    }

    if (!isAuditableHtmlUrl(parsed)) {
      continue;
    }

    const normalized = normalizeUrlWithoutHash(parsed);
    if (!seen.has(normalized)) {
      seen.add(normalized);
      urls.push(normalized);
    }
  }

  return urls;
}

export function parseSitemapIndexXml(xmlText: string): string[] {
  if (!/<sitemapindex\b/i.test(xmlText)) {
    return [];
  }
  return extractLocValues(xmlText);
}

export function extractSameOriginLinks(
  html: string,
  baseUrl: string,
  rootOrigin: string,
): string[] {
  const links: string[] = [];
  const seen = new Set<string>();
  const hrefRegex = /<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi;
  let match: RegExpExecArray | null;

  while ((match = hrefRegex.exec(html)) !== null) {
    const rawHref = (match[1] ?? match[2] ?? match[3] ?? '').trim();
    if (
      !rawHref ||
      rawHref.startsWith('#') ||
      /^(javascript|mailto|tel|data):/i.test(rawHref)
    ) {
      continue;
    }

    let resolved: URL;
    try {
      resolved = new URL(decodeXmlEntities(rawHref), baseUrl);
    } catch {
      continue;
    }

    if (resolved.origin !== rootOrigin) {
      continue;
    }

    if (!isAuditableHtmlUrl(resolved)) {
      continue;
    }

    const normalized = normalizeUrlWithoutHash(resolved);
    if (!seen.has(normalized)) {
      seen.add(normalized);
      links.push(normalized);
    }
  }

  return links;
}

export interface DiscoverOptions {
  entryUrl: string;
  maxPages: number;
  sitemapUrl?: string;
  allowLocal?: boolean;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export interface DiscoverResult {
  canonicalEntryUrl: string;
  rootOrigin: string;
  urls: string[];
}

interface SafeFetchResult {
  finalUrl: string;
  status: number;
  contentType: string;
  body: string;
}

async function safeFetch(
  rawUrl: string,
  allowLocal: boolean,
  timeoutMs: number,
  fetchImpl: typeof fetch,
): Promise<SafeFetchResult> {
  let currentUrl = validateTargetUrl(rawUrl, allowLocal).href;
  const maxRedirects = 5;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await fetchImpl(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'user-agent': 'edu-a11y-audit/0.1.0 (+https://github.com/mrsky1001/edu-a11y-audit)',
          accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        },
      });
    } finally {
      clearTimeout(timer);
    }

    if (response.url && response.url !== currentUrl) {
      validateTargetUrl(response.url, allowLocal);
      currentUrl = response.url;
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        throw new Error(`Redirect response (${response.status}) missing Location header.`);
      }
      const nextUrl = new URL(location, currentUrl);
      validateTargetUrl(nextUrl.href, allowLocal);
      currentUrl = nextUrl.href;
      continue;
    }

    const body = await response.text();
    const contentType = response.headers.get('content-type') ?? '';
    return {
      finalUrl: currentUrl,
      status: response.status,
      contentType,
      body,
    };
  }

  throw new Error(`Too many redirects while fetching "${rawUrl}".`);
}

export async function discoverUrls(options: DiscoverOptions): Promise<DiscoverResult> {
  const allowLocal = Boolean(options.allowLocal);
  const maxPages = Math.max(1, Math.floor(options.maxPages));
  const timeoutMs = options.timeoutMs ?? 15000;
  const fetchImpl = options.fetchImpl ?? fetch;

  const validatedEntry = validateTargetUrl(options.entryUrl, allowLocal);
  const entryFetch = await safeFetch(validatedEntry.href, allowLocal, timeoutMs, fetchImpl);
  const canonicalParsed = validateTargetUrl(entryFetch.finalUrl, allowLocal);
  const canonicalEntryUrl = normalizeUrlWithoutHash(canonicalParsed);
  const rootOrigin = canonicalParsed.origin;

  const collected: string[] = [];
  const seen = new Set<string>();
  const prefetchedHtml = new Map<string, string>();

  if (entryFetch.contentType.toLowerCase().includes('html') || entryFetch.body.includes('<')) {
    prefetchedHtml.set(canonicalEntryUrl, entryFetch.body);
  }

  const pushUnique = (candidate: string): boolean => {
    if (collected.length >= maxPages || seen.has(candidate)) {
      return false;
    }
    seen.add(candidate);
    collected.push(candidate);
    return true;
  };

  if (options.sitemapUrl) {
    const validatedSitemap = validateTargetUrl(options.sitemapUrl, allowLocal);
    const sitemapFetch = await safeFetch(validatedSitemap.href, allowLocal, timeoutMs, fetchImpl);
    if (sitemapFetch.status >= 400) {
      throw new Error(
        `Failed to fetch sitemap "${validatedSitemap.href}" (HTTP ${sitemapFetch.status}).`,
      );
    }

    const childSitemaps = parseSitemapIndexXml(sitemapFetch.body);
    if (childSitemaps.length > 0) {
      for (const childUrl of childSitemaps.slice(0, 10)) {
        if (collected.length >= maxPages) {
          break;
        }
        try {
          const validChild = validateTargetUrl(childUrl, allowLocal);
          const childFetch = await safeFetch(validChild.href, allowLocal, timeoutMs, fetchImpl);
          if (childFetch.status < 400) {
            const childUrls = parseSitemapXml(childFetch.body, rootOrigin, maxPages - collected.length);
            for (const u of childUrls) {
              pushUnique(u);
            }
          }
        } catch {
          // Ignore unreachable or unsafe child sitemap entries while keeping valid ones.
        }
      }
    } else {
      const sitemapUrls = parseSitemapXml(sitemapFetch.body, rootOrigin, maxPages);
      for (const u of sitemapUrls) {
        pushUnique(u);
      }
    }
  }

  if (collected.length < maxPages) {
    const queue: string[] = [canonicalEntryUrl];
    const visitedBfs = new Set<string>();

    while (queue.length > 0 && collected.length < maxPages) {
      const current = queue.shift()!;
      if (visitedBfs.has(current)) {
        continue;
      }
      visitedBfs.add(current);
      pushUnique(current);

      if (collected.length >= maxPages) {
        break;
      }

      let html = prefetchedHtml.get(current);
      if (html === undefined) {
        try {
          const res = await safeFetch(current, allowLocal, timeoutMs, fetchImpl);
          if (res.status >= 400 || !res.contentType.toLowerCase().includes('html')) {
            continue;
          }
          html = res.body;
        } catch {
          continue;
        }
      }

      const discoveredLinks = extractSameOriginLinks(html, current, rootOrigin);
      for (const link of discoveredLinks) {
        if (!visitedBfs.has(link)) {
          queue.push(link);
        }
      }
    }
  }

  return {
    canonicalEntryUrl,
    rootOrigin,
    urls: collected.slice(0, maxPages),
  };
}

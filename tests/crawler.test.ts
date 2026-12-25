import { describe, expect, it, vi } from 'vitest';
import {
  discoverUrls,
  extractSameOriginLinks,
  isAuditableHtmlUrl,
  parseSitemapIndexXml,
  parseSitemapXml,
  validateTargetUrl,
} from '../src/crawler.js';

function mockResponse(body: string, init: { status?: number; contentType?: string; headers?: Record<string, string>; url?: string } = {}): Response {
  const status = init.status ?? 200;
  const headers = new Headers(init.headers ?? {});
  if (init.contentType !== undefined) {
    headers.set('content-type', init.contentType);
  } else if (!headers.has('content-type')) {
    headers.set('content-type', 'text/html; charset=utf-8');
  }
  const response = new Response(status >= 300 && status < 400 ? null : body, {
    status,
    headers,
  });
  if (init.url) {
    Object.defineProperty(response, 'url', { value: init.url });
  }
  return response;
}

describe('validateTargetUrl', () => {
  it('allows standard public http and https URLs', () => {
    expect(validateTargetUrl('https://example.edu/admissions').href).toBe(
      'https://example.edu/admissions',
    );
    expect(validateTargetUrl('http://college.gov/').href).toBe('http://college.gov/');
  });

  it('rejects unsupported protocols and embedded credentials', () => {
    expect(() => validateTargetUrl('ftp://example.edu/file')).toThrow(/Unsupported URL protocol/i);
    expect(() => validateTargetUrl('file:///etc/passwd')).toThrow(/Unsupported URL protocol/i);
    expect(() => validateTargetUrl('https://user:pass@example.edu/')).toThrow(/embedded credentials/i);
  });

  it('rejects invalid URLs', () => {
    expect(() => validateTargetUrl('not-a-url')).toThrow(/Invalid URL/i);
  });

  it('blocks localhost and RFC1918 private IPs by default', () => {
    expect(() => validateTargetUrl('http://localhost:3000/')).toThrow(/Blocked local or private/i);
    expect(() => validateTargetUrl('http://127.0.0.1:8080/')).toThrow(/Blocked local or private/i);
    expect(() => validateTargetUrl('http://10.0.0.5/')).toThrow(/Blocked local or private/i);
    expect(() => validateTargetUrl('http://172.16.4.2/')).toThrow(/Blocked local or private/i);
    expect(() => validateTargetUrl('http://192.168.1.10/')).toThrow(/Blocked local or private/i);
    expect(() => validateTargetUrl('http://[::1]:3000/')).toThrow(/Blocked local or private/i);
    expect(() => validateTargetUrl('http://[fc00::1]/')).toThrow(/Blocked local or private/i);
  });

  it('allows localhost and loopback when allowLocal is true', () => {
    expect(validateTargetUrl('http://localhost:3000/', true).hostname).toBe('localhost');
    expect(validateTargetUrl('http://127.0.0.1:8080/', true).hostname).toBe('127.0.0.1');
    expect(validateTargetUrl('http://[::1]:8080/', true).hostname).toBe('[::1]');
  });

  it('always blocks link-local and cloud metadata targets even when allowLocal is true', () => {
    expect(() => validateTargetUrl('http://169.254.169.254/latest/meta-data/', true)).toThrow(
      /Blocked link-local or cloud metadata/i,
    );
    expect(() => validateTargetUrl('http://[fe80::1]/', true)).toThrow(
      /Blocked link-local or cloud metadata/i,
    );
    expect(() => validateTargetUrl('http://[::ffff:169.254.169.254]/', true)).toThrow(
      /Blocked link-local or cloud metadata/i,
    );
    expect(() => validateTargetUrl('http://metadata.google.internal/', true)).toThrow(
      /Blocked link-local or cloud metadata/i,
    );
  });
});

describe('isAuditableHtmlUrl', () => {
  it('accepts extensionless routes and HTML files', () => {
    expect(isAuditableHtmlUrl(new URL('https://example.edu/'))).toBe(true);
    expect(isAuditableHtmlUrl(new URL('https://example.edu/about/accessibility'))).toBe(true);
    expect(isAuditableHtmlUrl(new URL('https://example.edu/lecture.html'))).toBe(true);
  });

  it('filters non-HTML downloadable assets', () => {
    expect(isAuditableHtmlUrl(new URL('https://example.edu/syllabus.pdf'))).toBe(false);
    expect(isAuditableHtmlUrl(new URL('https://example.edu/archive.zip'))).toBe(false);
    expect(isAuditableHtmlUrl(new URL('https://example.edu/media/clip.mp4'))).toBe(false);
    expect(isAuditableHtmlUrl(new URL('https://example.edu/styles/main.css'))).toBe(false);
    expect(isAuditableHtmlUrl(new URL('mailto:info@example.edu'))).toBe(false);
  });
});

describe('parseSitemapXml and parseSitemapIndexXml', () => {
  it('parses same-origin auditable URLs from a urlset sitemap and enforces maxPages', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
        <url><loc>https://example.edu/</loc></url>
        <url><loc>https://example.edu/about#team</loc></url>
        <url><loc>https://example.edu/about</loc></url>
        <url><loc>https://example.edu/syllabus.pdf</loc></url>
        <url><loc>https://other.org/external</loc></url>
        <url><loc><![CDATA[https://example.edu/courses?term=fall&amp;year=2027]]></loc></url>
        <url><loc>https://example.edu/extra</loc></url>
      </urlset>`;

    expect(parseSitemapXml(xml, 'https://example.edu', 3)).toEqual([
      'https://example.edu/',
      'https://example.edu/about',
      'https://example.edu/courses?term=fall&amp;year=2027',
    ]);
    expect(parseSitemapXml(xml, 'https://example.edu', 0)).toEqual([]);
  });

  it('returns empty from parseSitemapXml when given a sitemapindex', () => {
    const indexXml = `<?xml version="1.0" encoding="UTF-8"?>
      <sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
        <sitemap><loc>https://example.edu/sitemap-pages.xml</loc></sitemap>
        <sitemap><loc>https://example.edu/sitemap-courses.xml</loc></sitemap>
      </sitemapindex>`;

    expect(parseSitemapXml(indexXml, 'https://example.edu', 10)).toEqual([]);
    expect(parseSitemapIndexXml(indexXml)).toEqual([
      'https://example.edu/sitemap-pages.xml',
      'https://example.edu/sitemap-courses.xml',
    ]);
  });
});

describe('extractSameOriginLinks', () => {
  it('resolves relative links, strips hashes, deduplicates, and filters external/non-HTML links', () => {
    const html = `
      <a href="/lecture.html#top">Lecture</a>
      <a href="lecture.html">Lecture Dup</a>
      <a href="https://example.edu/contact?dept=it&amp;tab=1">Contact</a>
      <a href="https://example.edu/handbook.pdf">PDF</a>
      <a href="https://external.org/page">External</a>
      <a href="mailto:help@example.edu">Email</a>
      <a href="javascript:void(0)">JS</a>
      <a href="#section">Anchor</a>
    `;

    expect(
      extractSameOriginLinks(html, 'https://example.edu/index.html', 'https://example.edu'),
    ).toEqual([
      'https://example.edu/lecture.html',
      'https://example.edu/contact?dept=it&tab=1',
    ]);
  });
});

describe('discoverUrls', () => {
  it('discovers pages from a urlset sitemap and caps at maxPages', async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url === 'https://example.edu/') {
        return mockResponse('<html><body><a href="/fallback">Fallback</a></body></html>');
      }
      if (url === 'https://example.edu/sitemap.xml') {
        return mockResponse(
          `<urlset>
            <url><loc>https://example.edu/</loc></url>
            <url><loc>https://example.edu/lecture.html</loc></url>
            <url><loc>https://example.edu/syllabus.pdf</loc></url>
            <url><loc>https://example.edu/third.html</loc></url>
          </urlset>`,
          { contentType: 'application/xml' },
        );
      }
      return mockResponse('Not found', { status: 404 });
    }) as unknown as typeof fetch;

    const result = await discoverUrls({
      entryUrl: 'https://example.edu/',
      sitemapUrl: 'https://example.edu/sitemap.xml',
      maxPages: 2,
      fetchImpl,
    });

    expect(result.canonicalEntryUrl).toBe('https://example.edu/');
    expect(result.urls).toEqual([
      'https://example.edu/',
      'https://example.edu/lecture.html',
    ]);
  });

  it('expands a 1-level sitemapindex while skipping unsafe child entries', async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url === 'https://example.edu/') {
        return mockResponse('<html><body>Home</body></html>');
      }
      if (url === 'https://example.edu/sitemap_index.xml') {
        return mockResponse(
          `<sitemapindex>
            <sitemap><loc>http://169.254.169.254/latest/meta-data/</loc></sitemap>
            <sitemap><loc>https://example.edu/sitemap-main.xml</loc></sitemap>
          </sitemapindex>`,
          { contentType: 'application/xml' },
        );
      }
      if (url === 'https://example.edu/sitemap-main.xml') {
        return mockResponse(
          `<urlset>
            <url><loc>https://example.edu/page-1</loc></url>
            <url><loc>https://example.edu/page-2</loc></url>
          </urlset>`,
          { contentType: 'application/xml' },
        );
      }
      return mockResponse('Not found', { status: 404 });
    }) as unknown as typeof fetch;

    const result = await discoverUrls({
      entryUrl: 'https://example.edu/',
      sitemapUrl: 'https://example.edu/sitemap_index.xml',
      maxPages: 2,
      fetchImpl,
    });

    expect(result.urls).toEqual([
      'https://example.edu/page-1',
      'https://example.edu/page-2',
    ]);
  });

  it('crawls same-origin links with BFS capped by maxPages', async () => {
    const pages: Record<string, string> = {
      'https://example.edu/': '<a href="/a">A</a><a href="/b">B</a><a href="https://other.org/x">X</a>',
      'https://example.edu/a': '<a href="/c">C</a><a href="/doc.pdf">Doc</a>',
      'https://example.edu/b': '<a href="/d">D</a>',
      'https://example.edu/c': '<p>C</p>',
    };
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      const html = pages[url];
      if (!html) {
        return mockResponse('Not found', { status: 404 });
      }
      return mockResponse(html);
    }) as unknown as typeof fetch;

    const result = await discoverUrls({
      entryUrl: 'https://example.edu/',
      maxPages: 3,
      fetchImpl,
    });

    expect(result.urls).toEqual([
      'https://example.edu/',
      'https://example.edu/a',
      'https://example.edu/b',
    ]);
  });

  it('rejects redirects to blocked metadata targets', async () => {
    const fetchImpl = vi.fn(async () =>
      mockResponse('', {
        status: 302,
        headers: { location: 'http://169.254.169.254/latest/meta-data/' },
      }),
    ) as unknown as typeof fetch;

    await expect(
      discoverUrls({
        entryUrl: 'https://example.edu/',
        maxPages: 1,
        fetchImpl,
      }),
    ).rejects.toThrow(/Blocked link-local or cloud metadata/i);
  });
});

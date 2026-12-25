import { createServer, type Server } from 'node:http';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runCli } from '../src/cli.js';
import { runAudit } from '../src/runner.js';

let server: Server;
let baseUrl: string;
const tempDirs: string[] = [];

const homeHtml = `<!DOCTYPE html>
<html>
<head><title>Campus Portal Home</title></head>
<body>
  <main>
    <h1>Welcome</h1>
    <img src="/banner.png">
    <form><input type="text" name="q"></form>
    <section id="media-issues">
      <video id="intro-video" src="/intro.mp4"></video>
      <audio id="campus-audio" src="/clip.mp3"></audio>
      <iframe id="yt-embed" src="/media-player/intro"></iframe>
    </section>
    <nav>
      <a href="/lecture.html">Accessible Lecture</a>
      <a href="/syllabus.pdf">Syllabus PDF</a>
      <a href="https://example.org/external">External</a>
    </nav>
  </main>
</body>
</html>`;

const lectureHtml = `<!DOCTYPE html>
<html lang="en">
<head><title>Accessible Lecture</title></head>
<body>
  <main>
    <h1>Accessible Lecture 1</h1>
    <video id="lecture-video" controls src="/lecture.mp4">
      <track kind="captions" src="/captions.vtt" srclang="en" label="English captions">
      <track kind="descriptions" src="/desc.vtt" srclang="en" label="Audio descriptions">
    </video>
    <div>
      <audio id="lecture-audio" controls aria-label="Lecture 1 audio" src="/lecture.mp3"></audio>
      <details>
        <summary>Transcript</summary>
        <p>Welcome to Lecture 1 on accessible web engineering.</p>
      </details>
    </div>
  </main>
</body>
</html>`;

beforeAll(async () => {
  server = createServer((req, res) => {
    const pathname = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
    if (pathname === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(homeHtml);
      return;
    }
    if (pathname === '/lecture.html') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(lectureHtml);
      return;
    }
    if (pathname === '/sitemap.xml') {
      res.writeHead(200, { 'content-type': 'application/xml; charset=utf-8' });
      res.end(`<?xml version="1.0" encoding="UTF-8"?>
        <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
          <url><loc>${baseUrl}/</loc></url>
          <url><loc>${baseUrl}/lecture.html</loc></url>
          <url><loc>${baseUrl}/syllabus.pdf</loc></url>
        </urlset>`);
      return;
    }
    if (pathname === '/media-player/intro') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end('<!DOCTYPE html><html lang="en"><head><title>Player</title></head><body><p>Embedded video player fixture</p></body></html>');
      return;
    }
    if (pathname === '/captions.vtt' || pathname === '/desc.vtt') {
      res.writeHead(200, { 'content-type': 'text/vtt; charset=utf-8' });
      res.end('WEBVTT\n\n00:00.000 --> 00:02.000\nSample cue.\n');
      return;
    }
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('Not found');
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

describe('integration: runAudit and runCli against local fixture site', () => {
  it('audits sitemap HTML pages, detects WCAG + multimodal media defects, and distinguishes accessible page', async () => {
    const summary = await runAudit({
      url: `${baseUrl}/`,
      sitemapUrl: `${baseUrl}/sitemap.xml`,
      maxPages: 5,
      outDir: join(tmpdir(), 'unused-out'),
      formats: ['json'],
      allowLocal: true,
    });

    expect(summary.pagesAudited).toBe(2);
    expect(summary.totalAxeViolations).toBeGreaterThan(0);
    expect(summary.totalMediaIssues).toBeGreaterThan(0);

    const homePage = summary.pages.find((p) => new URL(p.url).pathname === '/');
    const lecturePage = summary.pages.find((p) => new URL(p.url).pathname === '/lecture.html');
    expect(homePage).toBeDefined();
    expect(lecturePage).toBeDefined();

    const homeMediaIssues = homePage!.mediaFindings.map((f) => f.issueType);
    expect(homeMediaIssues).toContain('missing-captions');
    expect(homeMediaIssues).toContain('missing-audio-description');
    expect(homeMediaIssues).toContain('inaccessible-controls');
    expect(homeMediaIssues).toContain('missing-transcript');

    expect(lecturePage!.mediaFindings).toEqual([]);
    expect(lecturePage!.pageScore).toBeGreaterThan(homePage!.pageScore);
  });

  it('returns expected CLI exit codes and writes json, html, and md reports', async () => {
    const outDir = await mkdtemp(join(tmpdir(), 'edu-a11y-cli-'));
    tempDirs.push(outDir);

    // Without --allow-local, 127.0.0.1 must be blocked with exit code 2
    const blockedExit = await runCli(['node', 'edu-a11y-audit', `${baseUrl}/`, '--out', outDir]);
    expect(blockedExit).toBe(2);

    // With --allow-local, audit succeeds and generates all 3 report formats
    const okExit = await runCli([
      'node',
      'edu-a11y-audit',
      `${baseUrl}/`,
      '--sitemap',
      `${baseUrl}/sitemap.xml`,
      '--max-pages',
      '5',
      '--out',
      outDir,
      '--formats',
      'json,html,md',
      '--allow-local',
    ]);
    expect(okExit).toBe(0);

    expect(existsSync(join(outDir, 'audit-report.json'))).toBe(true);
    expect(existsSync(join(outDir, 'audit-report.html'))).toBe(true);
    expect(existsSync(join(outDir, 'audit-report.md'))).toBe(true);

    const jsonText = await readFile(join(outDir, 'audit-report.json'), 'utf8');
    const parsed = JSON.parse(jsonText) as { pagesAudited: number; overallScore: number };
    expect(parsed.pagesAudited).toBe(2);
    expect(parsed.overallScore).toBeLessThan(99);

    // With --fail-under 99, exit code must be 1
    const failExit = await runCli([
      'node',
      'edu-a11y-audit',
      `${baseUrl}/`,
      '--sitemap',
      `${baseUrl}/sitemap.xml`,
      '--max-pages',
      '5',
      '--out',
      outDir,
      '--formats',
      'json',
      '--fail-under',
      '99',
      '--allow-local',
    ]);
    expect(failExit).toBe(1);
  });
});

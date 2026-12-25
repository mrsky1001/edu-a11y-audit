import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { AuditSummary } from '../types.js';

export function formatJsonReport(summary: AuditSummary): string {
  return `${JSON.stringify(summary, null, 2)}\n`;
}

export async function writeJsonReport(
  summary: AuditSummary,
  outDir: string,
): Promise<string> {
  await mkdir(outDir, { recursive: true });
  const filePath = join(outDir, 'audit-report.json');
  await writeFile(filePath, formatJsonReport(summary), 'utf8');
  return filePath;
}

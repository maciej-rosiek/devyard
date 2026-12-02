import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { RunArtifacts } from './contract.ts';

const IMAGE_FILE = /\.(png|jpe?g|gif|webp)$/i;
const VIDEO_FILE = /\.(webm|mp4|mov)$/i;
const GITHUB_PULL_REQUEST = /github\.com\/[^/]+\/([^/]+)\/pull\/(\d+)/;

const reportedPullRequests = z.object({ pullRequests: z.array(z.object({ url: z.string().min(1) })).optional() });

function evidenceFiles(stepDir: string): string[] {
  const evidenceDir = join(stepDir, 'evidence');
  if (!existsSync(evidenceDir)) {
    return [];
  }
  return readdirSync(evidenceDir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name);
}

function pullRequestUrls(stepDir: string): string[] {
  const resultFile = join(stepDir, 'result.json');
  if (!existsSync(resultFile)) {
    return [];
  }
  try {
    const parsed = reportedPullRequests.safeParse(JSON.parse(readFileSync(resultFile, 'utf8')));
    return parsed.success ? (parsed.data.pullRequests ?? []).map((pullRequest) => pullRequest.url) : [];
  } catch {
    return [];
  }
}

export function pullRequestLabel(url: string): string {
  const match = GITHUB_PULL_REQUEST.exec(url);
  return match ? `${match[1]}#${match[2]}` : url;
}

export function runArtifacts(stepDir: string): RunArtifacts {
  if (stepDir === '' || !existsSync(stepDir)) {
    return { images: 0, videos: 0, pullRequests: [] };
  }
  const evidence = evidenceFiles(stepDir);
  return {
    images: evidence.filter((name) => IMAGE_FILE.test(name)).length,
    videos: evidence.filter((name) => VIDEO_FILE.test(name)).length,
    pullRequests: pullRequestUrls(stepDir).map((url) => ({ url, label: pullRequestLabel(url) })),
  };
}

import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { GateResult } from '../domain/steps.ts';
import type { GateCheck } from '../domain/tenancy.ts';
import type { ItemSandbox, PreparedCommand } from '../ports/sandbox.ts';

export async function runGate(checks: GateCheck[], worktreeDir: string, stepDir: string, sandbox: ItemSandbox): Promise<GateResult[]> {
  const results: GateResult[] = [];
  for (const check of checks.filter((candidate) => existsSync(join(worktreeDir, candidate.dir)))) {
    const log = `gate-${check.name}.log`;
    const cwd = join(worktreeDir, check.dir);
    const prepared = await sandbox.prepare({ program: 'sh', args: ['-c', check.command] }, cwd, 'gate');
    const { exitCode, output } = await runPrepared(prepared, cwd).finally(() => prepared.finish());
    writeFileSync(join(stepDir, log), `$ ${check.command}\n${output}`);
    results.push({ name: check.name, passed: exitCode === 0, log });
  }
  return results;
}

export function failedGateLog(results: GateResult[], stepDir: string): string {
  return results
    .filter((result) => !result.passed)
    .map((result) => `## ${result.name}\n\n${readFileSync(join(stepDir, result.log), 'utf8')}`)
    .join('\n\n');
}

function runPrepared({ program, args, env }: PreparedCommand, cwd: string): Promise<{ exitCode: number; output: string }> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    const child = spawn(program, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.on('error', (error) => resolve({ exitCode: 1, output: error.message }));
    child.on('close', (code) => resolve({ exitCode: code ?? 1, output: Buffer.concat(chunks).toString('utf8') }));
  });
}

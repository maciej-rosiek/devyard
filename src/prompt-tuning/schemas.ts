import { z } from 'zod';
import { APPLY_MODES, PROMPT_TUNING_OFF } from '../domain/prompt-tuning.ts';
import type { PromptTuningSettings, ProposalReport } from '../domain/prompt-tuning.ts';

export const promptTuningSettingsSchema: z.ZodType<PromptTuningSettings> = z.object({
  enabled: z.boolean().default(PROMPT_TUNING_OFF.enabled),
  cron: z.string().min(1).default(PROMPT_TUNING_OFF.cron),
  timeZone: z.string().min(1).default(Intl.DateTimeFormat().resolvedOptions().timeZone),
  minRuns: z.number().int().min(1).default(PROMPT_TUNING_OFF.minRuns),
  threshold: z.number().min(0).max(1).default(PROMPT_TUNING_OFF.threshold),
  prompt: z.string().min(1).default(PROMPT_TUNING_OFF.prompt),
  apply: z.enum(APPLY_MODES).default(PROMPT_TUNING_OFF.apply),
  branchPrefix: z.string().min(1).default(PROMPT_TUNING_OFF.branchPrefix),
});

export const storedPromptTuningSettings = promptTuningSettingsSchema.default(PROMPT_TUNING_OFF);

export const evidenceSchema = z.array(z.string());

export const proposalReportSchema: z.ZodType<ProposalReport> = z.object({
  promptFile: z.string().min(1),
  newContent: z.string().min(1),
  rationale: z.string().min(1),
  expectedEffect: z.string().default(''),
  evidence: evidenceSchema.default([]),
});

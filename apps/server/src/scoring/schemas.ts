import { z } from 'zod';
import { DEFAULT_SCORING_BATCH, SCORING_OFF } from '../domain/scores.ts';
import type { PromptIssue, ScoreCriterion, ScoreReport, ScoringSettings } from '../domain/scores.ts';

const unit = z.number().min(0).max(1);

export const scoringSettingsSchema: z.ZodType<ScoringSettings> = z.object({
  enabled: z.boolean().default(false),
  scorers: z
    .array(
      z.object({
        id: z.string().min(1),
        prompt: z.string().min(1),
        phases: z.array(z.string().min(1)).default([]),
        sample: unit.default(1),
        profile: z.string().default(''),
        model: z.string().default(''),
        effort: z.string().default(''),
      }),
    )
    .default([]),
  waitForFollowUpMinutes: z.number().min(0).default(1440),
  batchSize: z.number().int().min(1).max(50).default(DEFAULT_SCORING_BATCH),
});

export const storedScoringSettings = scoringSettingsSchema.default(SCORING_OFF);

export const scoreCriteriaSchema: z.ZodType<ScoreCriterion[]> = z.array(z.object({ name: z.string(), score: unit, note: z.string().default('') }));

export const promptIssuesSchema: z.ZodType<PromptIssue[]> = z.array(
  z.object({ quote: z.string(), problem: z.string(), suggestion: z.string().default('') }),
);

export const scoreReportSchema: z.ZodType<ScoreReport> = z.object({
  score: unit,
  criteria: scoreCriteriaSchema.default([]),
  summary: z.string().default(''),
  promptIssues: promptIssuesSchema.default([]),
});

import { z } from 'zod';
import { REVIEW_GUIDE_OFF } from '../domain/review-guide.ts';
import type { ReviewGuideSettings, StoredGuide } from '../domain/review-guide.ts';

export const reviewGuideSettingsSchema: z.ZodType<ReviewGuideSettings> = z.object({
  enabled: z.boolean().default(REVIEW_GUIDE_OFF.enabled),
  prompt: z.string().min(1).default(REVIEW_GUIDE_OFF.prompt),
  profile: z.string().default(REVIEW_GUIDE_OFF.profile),
  model: z.string().default(REVIEW_GUIDE_OFF.model),
  effort: z.string().default(REVIEW_GUIDE_OFF.effort),
});

export const storedReviewGuideSettings = reviewGuideSettingsSchema.default(REVIEW_GUIDE_OFF);

export interface GuideAnswer {
  blocks: { id: string; hunks: string[]; title: string; description: string; criticality: number; minor: boolean }[];
  layers: { title: string; summary: string; blocks: string[] }[];
}

export const guideAnswerSchema: z.ZodType<GuideAnswer> = z.object({
  blocks: z.array(
    z.object({
      id: z.coerce.string(),
      hunks: z.array(z.string()),
      title: z.string(),
      description: z.string().default(''),
      criticality: z.number().default(3),
      minor: z.boolean().default(false),
    }),
  ),
  layers: z.array(z.object({ title: z.string(), summary: z.string().default(''), blocks: z.array(z.coerce.string()) })).default([]),
});

export const storedGuideSchema: z.ZodType<StoredGuide> = z.object({
  state: z.enum(['running', 'finished', 'failed']),
  error: z.string(),
  agent: z.string(),
  model: z.string(),
  costUsd: z.number().nullable(),
  startedAt: z.string(),
  endedAt: z.string().nullable(),
  blocks: z.array(
    z.object({
      id: z.string(),
      repository: z.string(),
      path: z.string(),
      hunks: z.array(z.string()),
      title: z.string(),
      description: z.string(),
      criticality: z.number(),
      minor: z.boolean(),
    }),
  ),
  layers: z.array(z.object({ title: z.string(), summary: z.string(), blocks: z.array(z.string()) })),
});

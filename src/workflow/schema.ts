import { z } from 'zod';
import { LANES } from '../domain/workflow.ts';
import type { Move } from '../domain/workflow.ts';

const guardSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('maxRounds'),
    counter: z.string().min(1),
    limit: z.number().int().nonnegative(),
  }),
  z.object({ kind: z.literal('maxQuestions'), limit: z.number().int().nonnegative() }),
  z.object({ kind: z.literal('maxExpectedRounds'), limit: z.number().int().nonnegative() }),
  z.object({ kind: z.literal('noOpenDecisions') }),
]);

const moveObjectSchema = z.object({
  to: z.string().min(1),
  guards: z.array(guardSchema).default([]),
  fallback: z.string().min(1).optional(),
  incrementCounter: z.string().min(1).nullable().default(null),
  resetCounters: z.array(z.string().min(1)).default([]),
});

const moveSchema = z
  .union([z.string().min(1), moveObjectSchema])
  .transform((move): Move =>
    typeof move === 'string'
      ? { to: move, guards: [], fallback: move, incrementCounter: null, resetCounters: [] }
      : { ...move, fallback: move.fallback ?? move.to },
  );

const phaseBase = {
  id: z.string().min(1),
  title: z.string().min(1),
  lane: z.enum(LANES),
  sourceStatus: z.string().min(1).nullable().default(null),
};

const agentPhaseSchema = z.object({
  ...phaseBase,
  kind: z.literal('agent'),
  prompt: z.string().min(1),
  fastAgent: z.boolean().default(false),
  counter: z.string().min(1).nullable().default(null),
  takeItemChanges: z.boolean().default(false),
  readsQuestions: z.boolean().default(false),
  keepsEvidence: z.boolean().default(false),
  usesEvidence: z.boolean().default(false),
  forbidsChanges: z.boolean().default(false),
  continuesSession: z.boolean().default(false),
  sandbox: z.string().default(''),
  outcomes: z.record(z.string(), moveSchema),
  otherwise: z.string().min(1),
});

const commandPhaseSchema = z
  .object({
    ...phaseBase,
    kind: z.literal('command'),
    checks: z.enum(['gate', 'none']).default('gate'),
    sandbox: z.string().default(''),
    onPass: moveSchema,
    onFail: moveSchema.optional(),
  })
  .refine((phase) => phase.checks === 'none' || phase.onFail !== undefined, {
    message: 'a command phase that runs the gate needs onFail',
    path: ['onFail'],
  });

const personActionSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  description: z.string().default(''),
  style: z.enum(['primary', 'secondary', 'danger']).default('secondary'),
  requiresText: z.boolean().default(false),
  to: z.string().min(1).nullable().default(null),
  runs: z.string().min(1).nullable().default(null),
  workflow: z.string().min(1).nullable().default(null),
  resetCounters: z.array(z.string().min(1)).default([]),
});

const personPhaseSchema = z.object({
  ...phaseBase,
  kind: z.literal('person'),
  form: z.enum(['none', 'questions', 'session', 'spec-review', 'code-review']).default('none'),
  onMessage: z.string().min(1).nullable().default(null),
  actions: z.array(personActionSchema).default([]),
});

const interactivePhaseSchema = z.object({
  ...phaseBase,
  kind: z.literal('interactive'),
  prompt: z.string().min(1),
  sandbox: z.string().default(''),
  actions: z.array(personActionSchema).min(1),
});

const donePhaseSchema = z.object({ ...phaseBase, kind: z.literal('done') });

const sideStepSchema = z.object({
  id: z.string().min(1),
  prompt: z.string().min(1),
  fastAgent: z.boolean().default(false),
  usesEvidence: z.boolean().default(false),
  takeItemChanges: z.boolean().default(false),
  sandbox: z.string().default(''),
});

export const workflowSchema = z.object({
  name: z.string().regex(/^[a-z][a-z0-9-]*$/, 'use lowercase letters, digits and dashes'),
  title: z.string().min(1),
  description: z.string().default(''),
  start: z.string().min(1),
  takeOver: z.string().min(1).nullable().default(null),
  phases: z
    .array(
      z
        .discriminatedUnion('kind', [agentPhaseSchema, commandPhaseSchema, personPhaseSchema, interactivePhaseSchema, donePhaseSchema])
        .transform((phase) => (phase.kind === 'command' ? { ...phase, onFail: phase.onFail ?? phase.onPass } : phase)),
    )
    .min(1),
  sideSteps: z.array(sideStepSchema).default([]),
});

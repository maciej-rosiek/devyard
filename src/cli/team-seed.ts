import { storedPromptTuningSettings } from '../prompt-tuning/index.ts';
import { storedScoringSettings } from '../scoring/index.ts';
import { storedReviewGuideSettings } from '../review-guide/index.ts';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { parse } from 'yaml';
import { z } from 'zod';
import { NOTIFICATION_KINDS } from '../domain/notifications.ts';
import { CONTAINER_NETWORKS, CONTAINER_RUNTIMES, DEFAULT_CONTAINER, HOST_SANDBOX, NO_ENVIRONMENT, SANDBOX_KINDS } from '../domain/sandbox.ts';
import { NOTIFIER_KINDS, notifierAdapterFor } from '../notifiers/index.ts';
import { CODE_HOST_KINDS } from '../code-hosts/index.ts';
import { EFFORTS } from '../domain/tenancy.ts';
import type { Organization, Team } from '../domain/tenancy.ts';
import { readRepositoriesFile } from './repositories-file.ts';
import { mcpServerOf, mcpServersSchema } from './team-agent-tools.ts';
import { providersSchema, withDeclaredProviders } from './team-providers.ts';

const TEAM_FILE = 'team.yaml';
const SOURCES_FILE = 'sources.yaml';
const TRIGGERS_FILE = 'triggers.yaml';

const command = z.array(z.string().min(1));

const effort = z.union([z.enum(EFFORTS), z.literal('')]);

const executorSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('script'),
    root: z.string().min(1),
    create: command.min(1),
    attach: command.default([]),
    prepare: command.default([]),
    remove: command.default([]),
  }),
  z.object({ kind: z.literal('git-worktree'), root: z.string().min(1) }),
  z.object({ kind: z.literal('directory'), root: z.string().min(1) }),
]);

const sandboxProfileSchema = z.object({
  name: z.string().min(1),
  settingsFile: z.string().default(''),
  allowedHosts: z.array(z.string().min(1)).default([]),
  credentials: z.array(z.string().regex(/^[A-Z_][A-Z0-9_]*$/, 'use the name of an environment variable')).default([]),
  credentialFiles: z.array(z.string().regex(/^[A-Z_][A-Z0-9_]*$/, 'use the name of an environment variable')).default([]),
});

const containerSchema = z.object({
  runtime: z.enum(CONTAINER_RUNTIMES).default(DEFAULT_CONTAINER.runtime),
  image: z.string().default(DEFAULT_CONTAINER.image),
  proxyImage: z.string().min(1).default(DEFAULT_CONTAINER.proxyImage),
  network: z.enum(CONTAINER_NETWORKS).default(DEFAULT_CONTAINER.network),
  cpus: z.number().positive().nullable().default(DEFAULT_CONTAINER.cpus),
  memory: z.string().default(DEFAULT_CONTAINER.memory),
  pids: z.number().int().positive().nullable().default(DEFAULT_CONTAINER.pids),
  cacheVolume: z.string().default(DEFAULT_CONTAINER.cacheVolume),
});

const sandboxSchema = z
  .object({
    kind: z.enum(SANDBOX_KINDS).default('host'),
    defaultProfile: z.string().default(''),
    profiles: z.array(sandboxProfileSchema).default([]),
    agentWrapper: z.array(z.string().min(1)).default([]),
    gateWrapper: z.array(z.string().min(1)).default([]),
    container: containerSchema.default(DEFAULT_CONTAINER),
  })
  .refine((sandbox) => sandbox.kind !== 'container' || sandbox.container.image !== '', {
    message: 'a container sandbox needs container.image',
    path: ['container', 'image'],
  })
  .refine((sandbox) => sandbox.defaultProfile === '' || sandbox.profiles.some((profile) => profile.name === sandbox.defaultProfile), {
    message: 'defaultProfile names no profile',
    path: ['defaultProfile'],
  })
  .default(HOST_SANDBOX);

const fileInRepository = z
  .string()
  .min(1)
  .refine((path) => !isAbsolute(path) && !path.split(/[\\/]/).includes('..'), {
    message: 'use a path inside the repository, without .. or a leading /',
  });

const repositorySchema = z
  .object({
    name: z.string().min(1),
    cloneUrl: z.string().min(1),
    defaultBranch: z.string().min(1),
    copyFiles: z.array(fileInRepository).default([]),
    copyFrom: z.string().default(''),
  })
  .refine((repository) => repository.copyFiles.length === 0 || repository.copyFrom !== '', {
    message: 'copyFiles needs copyFrom, the checkout to copy them from',
    path: ['copyFrom'],
  });

const slug = z.string().regex(/^[a-z0-9][a-z0-9-]*$/);

const devyardConfigSchema = z.object({
  organizations: z
    .array(
      z.object({
        slug,
        name: z.string().min(1),
        teams: z.array(z.object({ slug, name: z.string().min(1), dir: z.string().min(1) })).min(1),
      }),
    )
    .min(1),
});

export const teamFileSchema = z.object({
  settings: z.object({
    workflowDir: z.string().min(1).default('workflows'),
    promptRoot: z.string().min(1).default('prompts'),
    homeDir: z.string().min(1),
    itemDocsDir: z.string().min(1).default('docs/items'),
    itemDocsFolder: z.string().min(1).default('{itemKey}'),
    itemRecordLine: z.string().default(''),
    codeHost: z
      .string()
      .default('github')
      .refine((kind) => CODE_HOST_KINDS.includes(kind), { message: `the code host must be one of: ${CODE_HOST_KINDS.join(', ')}` }),
    branchTemplate: z.string().min(1),
    repositories: z.array(repositorySchema).default([]),
    repositoriesFrom: z.string().min(1).optional(),
    executor: executorSchema,
    limits: z.object({
      parallelItems: z.number().int().min(1),
      agentTimeoutMinutes: z.number().int().min(1),
      quietAfterResultMinutes: z.number().min(0).default(5),
      removeWorktreeAfterDays: z.number().min(0).default(7),
      stallNoticeMinutes: z.number().min(0).default(10),
    }),
    gate: z.array(z.object({ name: z.string().min(1), dir: z.string().min(1), command: z.string().min(1) })).default([]),
    links: z.array(z.object({ label: z.string().min(1), url: z.string().min(1) })).default([]),
    sandbox: sandboxSchema,
    environment: z.object({ up: command.default([]), down: command.default([]) }).default(NO_ENVIRONMENT),
    notifiers: z
      .array(
        z
          .object({ id: z.string().min(1), kind: z.string().min(1), kinds: z.array(z.enum(NOTIFICATION_KINDS)).default([...NOTIFICATION_KINDS]) })
          .catchall(z.unknown())
          .transform(({ id, kind, kinds, ...config }) => ({ id, kind, kinds, config }))
          .superRefine(({ kind, config }, context) => {
            const problem = NOTIFIER_KINDS.includes(kind)
              ? notifierAdapterFor(kind).configError(config)
              : `unknown notifier '${kind}'. Devyard has: ${NOTIFIER_KINDS.join(', ')}`;
            if (problem !== undefined) {
              context.addIssue({ code: 'custom', message: problem });
            }
          }),
      )
      .default([]),
    defaultAgent: z.object({ profile: z.string().min(1), model: z.string(), effort: z.string() }),
    providers: providersSchema,
    mcpServers: mcpServersSchema,
    skills: z.array(z.string().min(1)).default([]),
    workerVariables: z.array(z.string().regex(/^[A-Z_][A-Z0-9_]*$/, 'use the name of an environment variable')).default([]),
    agents: z
      .array(
        z.object({
          name: z.string().min(1),
          provider: z.string().min(1),
          default: z.object({ model: z.string().min(1), effort: effort.default('') }),
          fast: z.object({ model: z.string().default(''), effort: effort.default('') }).default({ model: '', effort: '' }),
          models: z.array(z.string().min(1)).default([]),
          efforts: z.array(z.enum(EFFORTS)).default([]),
        }),
      )
      .min(1),
    scoring: storedScoringSettings,
    promptTuning: storedPromptTuningSettings,
    reviewGuide: storedReviewGuideSettings,
  }),
});

export interface TeamSeed {
  organization: Organization;
  team: Team;
  sourcesFile: string | undefined;
  triggersFile: string | undefined;
}

export function readTeamSeeds(configFile: string): TeamSeed[] {
  if (!existsSync(configFile)) {
    throw new Error(`${configFile} does not exist. It lists the organizations and teams of Devyard; see example/devyard.yaml`);
  }
  const configDir = dirname(configFile);
  const parsed = devyardConfigSchema.safeParse(parse(readFileSync(configFile, 'utf8')));
  if (!parsed.success) {
    throw new Error(`${configFile}: ${z.prettifyError(parsed.error)}`);
  }
  return parsed.data.organizations.flatMap((organization) =>
    organization.teams.map((team) => readTeamSeed(resolve(configDir, team.dir), organization, team)),
  );
}

function readTeamSeed(teamDir: string, organization: Pick<Organization, 'slug' | 'name'>, team: Pick<Team, 'slug' | 'name'>): TeamSeed {
  const file = join(teamDir, TEAM_FILE);
  if (!existsSync(file)) {
    throw new Error(`${file} does not exist. The team ${organization.slug}/${team.slug} needs its settings there`);
  }
  const parsed = teamFileSchema.safeParse(parse(readFileSync(file, 'utf8')));
  if (!parsed.success) {
    throw new Error(`${file}: ${z.prettifyError(parsed.error)}`);
  }
  const { repositoriesFrom, providers, mcpServers, skills, workerVariables, ...settings } = parsed.data.settings;
  const fromTeam = (path: string) => resolve(teamDir, path);
  const tools = { mcpServers: mcpServers.map(mcpServerOf), skills: skills.map(fromTeam) };
  const organizationId = `org-${organization.slug}`;
  const sourcesFile = join(teamDir, SOURCES_FILE);
  const triggersFile = join(teamDir, TRIGGERS_FILE);
  return {
    organization: { id: organizationId, slug: organization.slug, name: organization.name },
    team: {
      id: `team-${organization.slug}-${team.slug}`,
      organizationId,
      slug: team.slug,
      name: team.name,
      settings: {
        ...settings,
        agents: withDeclaredProviders(
          settings.agents.map((agent) => ({ ...agent, tools })),
          providers,
          workerVariables,
        ),
        workflowDir: fromTeam(settings.workflowDir),
        promptRoot: fromTeam(settings.promptRoot),
        homeDir: fromTeam(settings.homeDir),
        executor: { ...settings.executor, root: fromTeam(settings.executor.root) },
        sandbox: {
          ...settings.sandbox,
          profiles: settings.sandbox.profiles.map((profile) => ({
            ...profile,
            settingsFile: profile.settingsFile === '' ? '' : fromTeam(profile.settingsFile),
          })),
        },
        repositories: [
          ...settings.repositories.map((repository) => ({
            ...repository,
            copyFrom: repository.copyFrom === '' ? '' : fromTeam(repository.copyFrom),
          })),
          ...(repositoriesFrom === undefined ? [] : readRepositoriesFile(fromTeam(repositoriesFrom))),
        ],
      },
    },
    sourcesFile: existsSync(sourcesFile) ? sourcesFile : undefined,
    triggersFile: existsSync(triggersFile) ? triggersFile : undefined,
  };
}

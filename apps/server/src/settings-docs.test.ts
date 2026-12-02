import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { teamFileSchema } from './cli/team-seed.ts';
import { sourcesSeedSchema } from './sources/seed.ts';
import { pullRequestConfigSchema, scheduleConfigSchema, triggersSeedSchema, webhookConfigSchema } from './triggers/schemas.ts';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const CONFIGURATION_DOC = 'docs/configuration.md';
const ANY_ENTRY = '*';

interface Section {
  heading: string;
  spans: string[];
  rows: { keys: string[]; spans: string[] }[];
}

interface DocumentedFile {
  file: string;
  section: string;
  sectionsOfKeys: Record<string, string>;
  keyPaths: string[][];
}

function codeSpansOf(text: string): string[] {
  return [...text.matchAll(/`([^`]+)`/g)].map(([, span = '']) => span.replaceAll('[]', '').replace(/<[^>]+>/g, ANY_ENTRY));
}

function sectionsOf(markdown: string): Section[] {
  const lines = markdown.split('\n');
  let inFence = false;
  const prose = lines.map((line) => {
    if (line.startsWith('```')) {
      inFence = !inFence;
      return '';
    }
    return inFence ? '' : line;
  });
  const headings = prose.flatMap((line, index) => {
    const heading = /^(#+) (.+)$/.exec(line);
    return heading === null ? [] : [{ index, level: heading[1]?.length ?? 0, text: heading[2] ?? '' }];
  });
  return headings.map((heading) => {
    const end = headings.find((next) => next.index > heading.index && next.level <= heading.level)?.index ?? prose.length;
    const body = prose.slice(heading.index + 1, end);
    return {
      heading: heading.text,
      spans: body.flatMap(codeSpansOf),
      rows: body.filter((line) => line.startsWith('|')).map((line) => ({ keys: codeSpansOf(line.split('|')[1] ?? ''), spans: codeSpansOf(line) })),
    };
  });
}

function keyPathsOf(schema: unknown, prefix: string[]): string[][] {
  if (
    schema instanceof z.ZodOptional ||
    schema instanceof z.ZodNullable ||
    schema instanceof z.ZodDefault ||
    schema instanceof z.ZodPrefault ||
    schema instanceof z.ZodCatch ||
    schema instanceof z.ZodReadonly ||
    schema instanceof z.ZodArray
  ) {
    return keyPathsOf(schema.unwrap(), prefix);
  }
  if (schema instanceof z.ZodPipe) {
    return keyPathsOf(schema.in, prefix);
  }
  if (schema instanceof z.ZodRecord) {
    return keyPathsOf(schema.valueType, [...prefix, ANY_ENTRY]);
  }
  if (schema instanceof z.ZodUnion) {
    const paths = schema.options.flatMap((option) => keyPathsOf(option, prefix));
    return [...new Map(paths.map((path) => [path.join('.'), path])).values()];
  }
  if (schema instanceof z.ZodObject) {
    return Object.entries(schema.shape).flatMap(([key, value]) => {
      const nested = keyPathsOf(value, [...prefix, key]);
      return nested.length === 0 ? [[...prefix, key]] : nested;
    });
  }
  return [];
}

function undocumentedKeys({ file, section, sectionsOfKeys, keyPaths }: DocumentedFile): string[] {
  const sections = sectionsOf(readFileSync(join(ROOT, CONFIGURATION_DOC), 'utf8'));
  return keyPaths.flatMap((path) => {
    const [first = '', ...rest] = path;
    const heading = rest.length > 0 ? (sectionsOfKeys[first] ?? section) : section;
    const relativePath = heading === section ? path : rest;
    const found = sections.find((candidate) => candidate.heading === heading);
    const parent = relativePath.slice(0, -1).join('.');
    const leaf = relativePath.at(-1) ?? '';
    const documented =
      found !== undefined &&
      (found.spans.includes(relativePath.join('.')) ||
        (parent !== '' && found.rows.some((row) => row.keys.includes(parent) && row.spans.includes(leaf))));
    return documented
      ? []
      : [
          `${file}: the key ${path.join('.')} is not in the section "${heading}" of ${CONFIGURATION_DOC}. ` +
            `Name it there as \`${relativePath.join('.')}\`${parent === '' ? '' : `, or as \`${leaf}\` in the table row of \`${parent}\``}`,
        ];
  });
}

function sourceFilesIn(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === 'node_modules' || name === 'fixtures') {
      return [];
    }
    return statSync(path).isDirectory() ? sourceFilesIn(path) : /(?<!\.test)\.tsx?$/.test(name) ? [path] : [];
  });
}

describe('the docs of the settings', () => {
  it('names every DEVYARD_ variable that the server reads in docs/configuration.md', () => {
    // given
    const documented = new Set(codeSpansOf(readFileSync(join(ROOT, CONFIGURATION_DOC), 'utf8')));
    const read = sourceFilesIn(join(ROOT, 'apps', 'server', 'src')).flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/(?:['"`]|env\.)(DEVYARD_[A-Z0-9_]+)/g)].map(([, name = '']) => ({ file: relative(ROOT, file), name })),
    );

    // when
    const missing = read
      .filter(({ name }) => !documented.has(name))
      .map(({ file, name }) => `${file} reads ${name}: add a row for \`${name}\` to the table of "## Settings" in ${CONFIGURATION_DOC}`);

    // then
    expect(read.length).toBeGreaterThan(10);
    expect([...new Set(missing)]).toEqual([]);
  });

  it('documents every key of team.yaml as its path in its section, or in the row of its parent', () => {
    // given
    const team: DocumentedFile = {
      file: 'team.yaml',
      section: 'team.yaml',
      sectionsOfKeys: {
        agents: 'Agent profiles',
        providers: 'Model providers',
        mcpServers: 'MCP servers',
        executor: 'Executors',
        notifiers: 'Notifications',
        sandbox: 'Sandbox',
        scoring: 'Scoring',
        promptTuning: 'Prompt tuning',
      },
      keyPaths: keyPathsOf(teamFileSchema.shape.settings, []),
    };

    // when
    const missing = undocumentedKeys(team);

    // then
    expect(team.keyPaths.length).toBeGreaterThan(50);
    expect(missing).toEqual([]);
  });

  it('documents every key of sources.yaml as its path in its section, or in the row of its parent', () => {
    // given
    const sources: DocumentedFile = {
      file: 'sources.yaml',
      section: 'sources.yaml',
      sectionsOfKeys: {},
      keyPaths: keyPathsOf(sourcesSeedSchema.shape.sources, []),
    };

    // when
    const missing = undocumentedKeys(sources);

    // then
    expect(sources.keyPaths.length).toBeGreaterThan(10);
    expect(missing).toEqual([]);
  });

  it('documents every key of triggers.yaml and of each trigger kind as its path in its section, or in the row of its parent', () => {
    // given
    const triggers: DocumentedFile = {
      file: 'triggers.yaml',
      section: 'triggers.yaml',
      sectionsOfKeys: {},
      keyPaths: [triggersSeedSchema.shape.triggers, scheduleConfigSchema, webhookConfigSchema, pullRequestConfigSchema].flatMap((schema) =>
        keyPathsOf(schema, []),
      ),
    };

    // when
    const missing = undocumentedKeys(triggers);

    // then
    expect(triggers.keyPaths.length).toBeGreaterThan(15);
    expect(missing).toEqual([]);
  });
});

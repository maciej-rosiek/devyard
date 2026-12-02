import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const ADR_DIR = join(ROOT, 'docs', 'adr');
const ADR_INDEX = 'docs/adr/README.md';
const SKIPPED_DIRS = ['node_modules', 'dist', 'cache', '.git'];
const TEXT_ROOTS = ['apps/server/src', 'apps/web/src', 'apps/site', 'apps/docs', 'e2e', 'docs', 'example', 'README.md', 'AGENTS.md', 'ROADMAP.md'];
const TYPOGRAPHIC_PICTOGRAPHS = ['©', '®', '™', '↔', '↕', '↖', '↗', '↘', '↙', '↩', '↪'];
const EXACT_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const LOCAL_VERSION = /^(?:workspace|link):/;
const TIMER = /\b(?:setTimeout|setInterval|sleep|waitForTimeout)\b/;
const FOCUSED_TEST = /\b(?:it|test|describe|suite)(?:\.\w+)*\.only\b/;
const FOCUSED_SCENARIO = /(?:^|\s)@only\b/;

const packageFileSchema = z.object({
  dependencies: z.record(z.string(), z.string()).default({}),
  devDependencies: z.record(z.string(), z.string()).default({}),
  optionalDependencies: z.record(z.string(), z.string()).default({}),
});

interface Adr {
  file: string;
  number: string;
  text: string;
}

function filesUnder(path: string, skipHidden = false): string[] {
  if (!statSync(path).isDirectory()) {
    return [path];
  }
  return readdirSync(path).flatMap((name) =>
    SKIPPED_DIRS.includes(name) || (skipHidden && name.startsWith('.')) ? [] : filesUnder(join(path, name), skipHidden),
  );
}

function linesMatching(files: string[], pattern: RegExp): string[] {
  return files.flatMap((file) =>
    readFileSync(file, 'utf8')
      .split('\n')
      .flatMap((line, index) => (pattern.test(line) ? [`${relative(ROOT, file)}:${index + 1}: ${line.trim()}`] : [])),
  );
}

function adrs(): Adr[] {
  return readdirSync(ADR_DIR)
    .filter((file) => file.endsWith('.md') && file !== 'README.md')
    .sort()
    .map((file) => ({ file, number: /^(\d{4})-[a-z0-9-]+\.md$/.exec(file)?.[1] ?? '', text: readFileSync(join(ADR_DIR, file), 'utf8') }));
}

function problemsOf(adr: Adr, all: Adr[], indexRows: { number: string; file: string }[]): string[] {
  const where = `docs/adr/${adr.file}`;
  if (adr.number === '') {
    return [`${where}: name it NNNN-slug.md, with the next number and a slug of lowercase letters, digits and dashes`];
  }
  const rows = indexRows.filter((row) => row.file === adr.file);
  const heading = adr.text.split('\n').find((line) => line.startsWith('# ')) ?? '';
  const status = /^Status: (.+)$/m.exec(adr.text)?.[1];
  const statusLinks = [...(status ?? '').matchAll(/\[(\d{4})\]\(([^)]+)\)/g)];
  const superseding = /Superseded by \[(\d{4})\]/.exec(status ?? '')?.[1];
  return [
    ...(rows.length === 1 && rows[0]?.number === adr.number
      ? []
      : [`${where}: ${ADR_INDEX} needs exactly one row "| [${adr.number}](${adr.file}) | <decision> |", it has ${rows.length}`]),
    ...(heading.startsWith(`# ${adr.number}. `) ? [] : [`${where}: start the first heading with "# ${adr.number}. ", not "${heading}"`]),
    ...(status === undefined ? [`${where}: add a "Status: Accepted" line under the heading`] : []),
    ...statusLinks.flatMap(([link, number, file]) =>
      all.some((other) => other.file === file && other.number === number)
        ? []
        : [`${where}: the status links ${link}, which names no ADR of docs/adr/`],
    ),
    ...(superseding === undefined || all.some((other) => other.number === superseding)
      ? []
      : [`${where}: it is superseded by ${superseding}, which does not exist`]),
  ];
}

describe('the rules of the repository', () => {
  it('numbers the ADRs from 0001 without gaps and lists each once in the index, with its number, title and status', () => {
    // given
    const all = adrs();
    const indexRows = [...readFileSync(join(ROOT, ADR_INDEX), 'utf8').matchAll(/^\| \[(\d{4})\]\(([^)]+)\)/gm)].map(([, number = '', file = '']) => ({
      number,
      file,
    }));

    // when
    const numbers = all.map((adr) => adr.number).filter((number) => number !== '');
    const expected = numbers.map((_, index) => String(index + 1).padStart(4, '0'));
    const misnumbered = numbers.flatMap((number, index) =>
      number === expected[index] ? [] : [`docs/adr/${all[index]?.file}: expected the number ${expected[index]}; numbers are unique and have no gaps`],
    );
    const danglingRows = indexRows
      .filter((row) => !all.some((adr) => adr.file === row.file))
      .map((row) => `${ADR_INDEX}: the row of ${row.number} links ${row.file}, which does not exist`);
    const problems = [...misnumbered, ...danglingRows, ...all.flatMap((adr) => problemsOf(adr, all, indexRows))];

    // then
    expect(all.length).toBeGreaterThan(0);
    expect(problems).toEqual([]);
  });

  it('pins every dependency of every package.json to an exact version', () => {
    // given
    const packageFiles = filesUnder(ROOT, true).filter((file) => file.endsWith('/package.json'));

    // when
    const ranges = packageFiles.flatMap((file) => {
      const parsed = packageFileSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
      return Object.entries({ ...parsed.dependencies, ...parsed.devDependencies, ...parsed.optionalDependencies })
        .filter(([, version]) => !EXACT_VERSION.test(version) && !LOCAL_VERSION.test(version))
        .map(
          ([name, version]) =>
            `${relative(ROOT, file)}: ${name} is "${version}"; pin the exact version that pnpm-lock.yaml resolves, such as "1.2.3"`,
        );
    });

    // then
    expect(packageFiles).toContain(join(ROOT, 'package.json'));
    expect(ranges).toEqual([]);
  });

  it('has no emoji in the code, the docs and the example', () => {
    // given
    const files = TEXT_ROOTS.map((path) => join(ROOT, path))
      .filter(existsSync)
      .flatMap((path) => filesUnder(path))
      .filter((file) => !readFileSync(file).includes(0));

    // when
    const emoji = files.flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/\p{Extended_Pictographic}/gu)]
        .filter(([character]) => !TYPOGRAPHIC_PICTOGRAPHS.includes(character))
        .map(
          ([character]) => `${relative(ROOT, file)}: remove the emoji ${character} (U+${(character.codePointAt(0) ?? 0).toString(16).toUpperCase()})`,
        ),
    );

    // then
    expect(files.length).toBeGreaterThan(100);
    expect(emoji).toEqual([]);
  });

  it('lets the acceptance steps and scenarios wait on state, never on a timer', () => {
    // given
    const files = ['e2e/steps', 'e2e/features'].flatMap((dir) => filesUnder(join(ROOT, dir)));

    // when
    const timers = linesMatching(files, TIMER).map((line) => `${line}: wait with until(...) of e2e/driver/devyard.ts or a Playwright expect`);

    // then
    expect(files.length).toBeGreaterThan(0);
    expect(timers).toEqual([]);
  });

  it('focuses no test and no scenario', () => {
    // given
    const files = ['apps/server/src', 'apps/web/src', 'e2e'].flatMap((dir) => filesUnder(join(ROOT, dir)));

    // when
    const focused = [
      ...linesMatching(
        files.filter((file) => /\.(?:ts|tsx|js|cjs|mjs)$/.test(file)),
        FOCUSED_TEST,
      ),
      ...linesMatching(
        files.filter((file) => file.endsWith('.feature')),
        FOCUSED_SCENARIO,
      ),
    ].map((line) => `${line}: remove the focus, so the whole suite runs`);

    // then
    expect(focused).toEqual([]);
  });
});

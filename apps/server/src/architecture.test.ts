import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vite-plus/test';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC = join(ROOT, 'src');
const WEB = join(ROOT, '..', 'web', 'src');
const SERVER_PACKAGE = '@devyard/server/';
const MAX_LINES = 400;

const PURE = ['domain', 'ports'];
const OPEN_TO_ALL = ['domain', 'ports', 'shared'];
const ADAPTERS = ['agents', 'code-hosts', 'credentials', 'design-mocks', 'executors', 'notifiers', 'plugins', 'sandboxes'];
const SHARED_WITH_THE_WEB_APP = ['src/api/inbox-lanes.ts', 'src/api/runs.ts', 'src/api/score-summary.ts', 'src/shared/line-diff.ts'];

interface Import {
  from: string;
  to: string;
  spec: string;
}

function filesIn(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === 'node_modules' || name === 'dist' || name === 'fixtures') {
      return [];
    }
    return statSync(path).isDirectory() ? filesIn(path) : /\.tsx?$/.test(name) ? [path] : [];
  });
}

function importsOf(file: string): Import[] {
  return [...readFileSync(file, 'utf8').matchAll(/(?:from|import) '([^']+)'/g)].map(([, spec = '']) => ({
    from: relative(ROOT, file),
    to: spec.startsWith('.')
      ? relative(ROOT, resolve(dirname(file), spec))
      : spec.startsWith(SERVER_PACKAGE)
        ? `src/${spec.slice(SERVER_PACKAGE.length)}`
        : spec,
    spec,
  }));
}

function moduleOf(path: string): string {
  return path.split('/')[1]?.replace(/\.tsx?$/, '') ?? '';
}

const isTest = (path: string): boolean => /\.test\.tsx?$/.test(path);
const serverFiles = filesIn(SRC);
const serverImports = serverFiles.flatMap(importsOf).filter(({ to }) => to.startsWith('src/'));

function cyclesOf(edges: Map<string, Set<string>>): string[][] {
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const cycles: string[][] = [];
  const visit = (node: string): void => {
    index.set(node, index.size);
    low.set(node, index.get(node) ?? 0);
    stack.push(node);
    for (const next of edges.get(node) ?? []) {
      if (!index.has(next)) {
        visit(next);
        low.set(node, Math.min(low.get(node) ?? 0, low.get(next) ?? 0));
      } else if (stack.includes(next)) {
        low.set(node, Math.min(low.get(node) ?? 0, index.get(next) ?? 0));
      }
    }
    if (low.get(node) === index.get(node)) {
      const component = stack.splice(stack.indexOf(node));
      if (component.length > 1) {
        cycles.push(component.sort());
      }
    }
  };
  [...edges.keys()].forEach((node) => index.has(node) || visit(node));
  return cycles;
}

describe('the architecture', () => {
  it('keeps the domain and the ports free of other modules and of I/O', () => {
    // given
    const fromPure = serverFiles.filter((file) => PURE.includes(moduleOf(relative(ROOT, file)))).flatMap(importsOf);

    // when
    const leaks = fromPure.filter(({ to, spec }) => spec.startsWith('node:') || (to.startsWith('src/') && !PURE.includes(moduleOf(to))));

    // then
    expect(leaks).toEqual([]);
  });

  it('keeps the adapters away from the core', () => {
    // given
    const fromAdapters = serverImports.filter(({ from }) => ADAPTERS.includes(moduleOf(from)) && !isTest(from));

    // when
    const intoCore = fromAdapters.filter(({ to }) => ![...ADAPTERS, ...OPEN_TO_ALL].includes(moduleOf(to)));

    // then
    expect(intoCore).toEqual([]);
  });

  it('has no cycle between the modules', () => {
    // given
    const edges = new Map<string, Set<string>>();
    for (const { from, to } of serverImports.filter(({ from }) => !isTest(from))) {
      if (moduleOf(from) !== moduleOf(to)) {
        edges.set(moduleOf(from), (edges.get(moduleOf(from)) ?? new Set()).add(moduleOf(to)));
      }
    }

    // when
    const cycles = cyclesOf(edges);

    // then
    expect(cycles).toEqual([]);
  });

  it('enters another module through its index', () => {
    // given
    const crossing = serverImports.filter(({ from, to }) => !isTest(from) && moduleOf(from) !== moduleOf(to) && !OPEN_TO_ALL.includes(moduleOf(to)));

    // when
    const pastTheIndex = crossing.filter(({ to }) => !to.endsWith('/index.ts')).map(({ from, to }) => `${from} -> ${to}`);

    // then
    expect(pastTheIndex).toEqual([]);
  });

  it('keeps each file under 400 lines', () => {
    // given
    const files = [...serverFiles, ...filesIn(WEB)];

    // when
    const long = files.filter((file) => readFileSync(file, 'utf8').split('\n').length > MAX_LINES).map((file) => relative(ROOT, file));

    // then
    expect(long).toEqual([]);
  });

  it('gives the web app only the domain, the contracts and the code it shares with the server', () => {
    // given
    const fromWeb = filesIn(WEB)
      .flatMap(importsOf)
      .filter(({ to }) => to.startsWith('src/'));

    // when
    const reached = fromWeb.filter(
      ({ to }) => !to.startsWith('src/domain/') && !/^src\/api\/[a-z-]*contract\.ts$/.test(to) && !SHARED_WITH_THE_WEB_APP.includes(to),
    );
    const sharedWithIo = SHARED_WITH_THE_WEB_APP.flatMap((file) => importsOf(join(ROOT, file))).filter(({ spec }) => spec.startsWith('node:'));

    // then
    expect([...reached, ...sharedWithIo]).toEqual([]);
  });
});

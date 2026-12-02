const CONTEXT = 3;

type Edit = { kind: ' ' | '-' | '+'; line: string; oldNumber: number; newNumber: number };

function editsOf(before: string[], after: string[]): Edit[] {
  const rows = before.length + 1;
  const columns = after.length + 1;
  const common = new Uint32Array(rows * columns);
  for (let i = before.length - 1; i >= 0; i -= 1) {
    for (let j = after.length - 1; j >= 0; j -= 1) {
      common[i * columns + j] =
        before[i] === after[j]
          ? (common[(i + 1) * columns + j + 1] ?? 0) + 1
          : Math.max(common[(i + 1) * columns + j] ?? 0, common[i * columns + j + 1] ?? 0);
    }
  }
  const edits: Edit[] = [];
  let i = 0;
  let j = 0;
  while (i < before.length || j < after.length) {
    if (i < before.length && j < after.length && before[i] === after[j]) {
      edits.push({ kind: ' ', line: before[i] ?? '', oldNumber: i + 1, newNumber: j + 1 });
      i += 1;
      j += 1;
    } else if (i < before.length && (j === after.length || (common[(i + 1) * columns + j] ?? 0) >= (common[i * columns + j + 1] ?? 0))) {
      edits.push({ kind: '-', line: before[i] ?? '', oldNumber: i + 1, newNumber: j });
      i += 1;
    } else {
      edits.push({ kind: '+', line: after[j] ?? '', oldNumber: i, newNumber: j + 1 });
      j += 1;
    }
  }
  return edits;
}

export function unifiedDiff(fileName: string, before: string, after: string): string {
  const edits = editsOf(before.split('\n'), after.split('\n'));
  const changed = edits.flatMap((edit, index) => (edit.kind === ' ' ? [] : [index]));
  if (changed.length === 0) {
    return '';
  }
  const hunks: [number, number][] = [];
  for (const index of changed) {
    const start = Math.max(0, index - CONTEXT);
    const end = Math.min(edits.length - 1, index + CONTEXT);
    const last = hunks.at(-1);
    if (last !== undefined && start <= last[1] + 1) {
      last[1] = end;
    } else {
      hunks.push([start, end]);
    }
  }
  const lines = [`--- a/${fileName}`, `+++ b/${fileName}`];
  for (const [start, end] of hunks) {
    const part = edits.slice(start, end + 1);
    const first = part[0];
    const oldCount = part.filter((edit) => edit.kind !== '+').length;
    const newCount = part.filter((edit) => edit.kind !== '-').length;
    lines.push(`@@ -${first?.oldNumber ?? 0},${oldCount} +${first?.newNumber ?? 0},${newCount} @@`);
    lines.push(...part.map((edit) => `${edit.kind}${edit.line}`));
  }
  return `${lines.join('\n')}\n`;
}

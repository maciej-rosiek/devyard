import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const [counterFile = ''] = process.argv.slice(2);
const issued = existsSync(counterFile) ? Number(readFileSync(counterFile, 'utf8')) + 1 : 1;
writeFileSync(counterFile, String(issued));
process.stdout.write(`token-${issued}\n`);

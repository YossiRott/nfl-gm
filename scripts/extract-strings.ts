/** Lists every English string passed to t() as JSON, ready to be translated. Usage: npx tsx scripts/extract-strings.ts > strings.json */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : /\.tsx?$/.test(e.name) ? [join(d, e.name)] : []));
const out = new Set<string>();
for (const f of files('src')) for (const m of readFileSync(f, 'utf8').matchAll(/\bt\('((?:[^'\\]|\\.)+)'/g)) out.add(m[1].replace(/\\(.)/g, '$1'));
process.stdout.write(`${JSON.stringify(Object.fromEntries([...out].sort().map((x) => [x, x])), null, 2)}\n`);

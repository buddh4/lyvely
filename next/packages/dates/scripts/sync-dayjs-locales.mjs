// Copies dayjs's ESM locales next to the locale manager, which loads them on demand by name.
// The files import `../index` inside dayjs; the copies import `dayjs` instead. Runs on install; output is gitignored.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const source = join(dirname(require.resolve('dayjs/package.json')), 'esm', 'locale');
const target = fileURLToPath(new URL('../src/adapters/dayjs/locales', import.meta.url));

mkdirSync(target, { recursive: true });
let count = 0;
for (const file of readdirSync(source)) {
  if (!file.endsWith('.js')) continue;
  const code = readFileSync(join(source, file), 'utf8').replace(
    /from '\.\.\/index'/g,
    "from 'dayjs'"
  );
  writeFileSync(join(target, file), code);
  count++;
}
console.log(`Synced ${count} dayjs locales`);

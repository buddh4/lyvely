#!/usr/bin/env node
// Porting helper: rewrites v1's `@/…` imports in a source tree to relative paths, and package names
// to their v2 equivalents. Usage: node tools/rewrite-alias.mjs <srcRoot> [from=to ...]
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';

const [root, ...renames] = process.argv.slice(2);
if (!root) throw new Error('Usage: rewrite-alias.mjs <srcRoot> [from=to ...]');
const srcRoot = resolve(root);
const packageRenames = renames.map((pair) => pair.split('='));

const files = [];
(function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      walk(path);
    } else if (['.ts', '.vue', '.css', '.scss'].includes(extname(path))) {
      files.push(path);
    }
  }
})(srcRoot);

let changed = 0;
for (const file of files) {
  const before = readFileSync(file, 'utf8');
  let after = before.replace(/(['"])@\/([^'"]*)\1/g, (_, quote, target) => {
    let path = relative(dirname(file), join(srcRoot, target)).replaceAll('\\', '/');
    if (!path.startsWith('.')) {
      path = `./${path}`;
    }
    return `${quote}${path}${quote}`;
  });
  for (const [from, to] of packageRenames) {
    after = after.replace(
      new RegExp(`(['"])${from.replace(/[/.]/g, '\\$&')}(['"/])`, 'g'),
      `$1${to}$2`
    );
  }
  if (after !== before) {
    writeFileSync(file, after);
    changed++;
  }
}
console.log(`Rewrote ${changed} of ${files.length} files under ${srcRoot}`);

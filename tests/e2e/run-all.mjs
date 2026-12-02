// Runs every E2E suite (each in its own headless browser) and prints a summary.
// Usage: node tests/e2e/run-all.mjs [suite-name ...]   e.g. "panel popup"
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const only = process.argv.slice(2);
const suites = fs.readdirSync(HERE)
  .filter((f) => f.endsWith('.e2e.mjs'))
  .filter((f) => !only.length || only.some((o) => f.startsWith(o)))
  .sort();

const results = [];
for (const file of suites) {
  console.log(`\n━━ ${file}`);
  const started = Date.now();
  const code = await new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(HERE, file)], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; process.stdout.write(d); });
    child.stderr.on('data', (d) => process.stderr.write(d));
    child.on('close', (c) => {
      const m = out.match(/: (\d+) passed, (\d+) failed/);
      results.push({ file, code: c, passed: m ? +m[1] : 0, failed: m ? +m[2] : '?', secs: ((Date.now() - started) / 1000).toFixed(0) });
      resolve(c);
    });
  });
  void code;
}

console.log('\n━━ Summary');
let total = 0;
let bad = 0;
for (const r of results) {
  total += r.passed;
  if (r.code !== 0) bad++;
  console.log(`${r.code === 0 ? '✓' : '✗'} ${r.file.padEnd(22)} ${String(r.passed).padStart(3)} passed  ${String(r.failed).padStart(2)} failed  ${r.secs}s`);
}
console.log(`\n${total} checks, ${bad ? `${bad} suite(s) failed` : 'all suites passed'}`);
process.exit(bad ? 1 : 0);

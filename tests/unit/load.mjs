import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src');

// Runs extension scripts (which publish themselves on globalThis) in a fresh sandbox.
export function load(files, globals = {}) {
  const ctx = vm.createContext({ console, URL, ...globals });
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(SRC, f), 'utf8'), ctx, { filename: f });
  return ctx;
}

// Objects created inside the sandbox have foreign prototypes, which deepStrictEqual rejects;
// clone function results back into this realm.
export const plain = (api) => Object.fromEntries(Object.entries(api).map(([k, v]) => [
  k,
  typeof v === 'function' ? (...a) => { const r = v(...a); return r && typeof r === 'object' ? structuredClone(r) : r; } : v,
]));

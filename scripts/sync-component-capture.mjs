import { readFileSync, writeFileSync } from 'node:fs';

// Keep the student host's standalone script identical to the exported lesson kernel.
const source = readFileSync('src/components/capture.ts', 'utf8');
const kernel = source
  .slice(source.indexOf('export function'))
  .replace('export function', 'function');
const file = 'electron/classroom/student-activity-views.js';
const current = readFileSync(file, 'utf8');
const marker = current.indexOf('// Sandboxed component-authored student views.');
if (marker < 0) throw Error('Missing student activity runner marker');
writeFileSync(file, kernel + '\n' + current.slice(marker));

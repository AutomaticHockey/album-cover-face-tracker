// The screens need a browser to run, so at least make sure every script can be read.
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';

const dir = new URL('../app/src/main/assets/www/', import.meta.url);
for (const f of readdirSync(dir).filter(f => f.endsWith('.js'))) {
  test(f + ' has no syntax errors', () => {
    execFileSync(process.execPath, ['--input-type=module', '--check'], { input: readFileSync(new URL(f, dir)), stdio: ['pipe', 'ignore', 'pipe'] });
  });
}

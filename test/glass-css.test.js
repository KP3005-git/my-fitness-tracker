import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const css = (await readFile(new URL('../src/style.css', import.meta.url), 'utf8'))
  .replace(/\/\*[\s\S]*?\*\//g, '');

test('backdrop filters have matching Safari declarations in the same rule', () => {
  for (const [, declarations] of css.matchAll(/\{([^{}]*)\}/g)) {
    const values = (property) => [...declarations.matchAll(
      new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;]+)`, 'g'),
    )].map(([, value]) => value.trim());

    for (const filter of values('backdrop-filter')) {
      assert.ok(values('-webkit-backdrop-filter').includes(filter), declarations.trim());
    }
  }
});

test('the stylesheet includes a reduced-transparency media block', () => {
  assert.match(css, /@media\s*\(\s*prefers-reduced-transparency\s*:\s*reduce\s*\)\s*\{/);
});

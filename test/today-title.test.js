import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('the Today page header brand reads King Maker', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const match = html.match(/<span class="brand-copy"><span>([^<]*)<\/span><small>/);
  assert.equal(match?.[1], 'King Maker');
});

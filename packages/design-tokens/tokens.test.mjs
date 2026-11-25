import assert from 'node:assert/strict';
import test from 'node:test';
import { contrast, loadTokens, MODES } from './lib.mjs';

const t = loadTokens();

test('every colour has a valid light and dark hex value', () => {
  for (const [name, v] of Object.entries(t.color)) {
    for (const mode of MODES) {
      assert.match(v[mode], /^#[0-9a-f]{6}$/, `${name}.${mode}`);
    }
  }
});

for (const mode of MODES) {
  test(`contrast pairs pass in ${mode} mode`, () => {
    const failures = [];
    for (const [fg, bg, min] of t.contrast.pairs) {
      const ratio = contrast(t.color[fg][mode], t.color[bg][mode]);
      if (ratio < min) failures.push(`${fg} on ${bg}: ${ratio.toFixed(2)} < ${min}`);
    }
    assert.deepEqual(failures, []);
  });
}

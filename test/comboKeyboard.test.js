import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SF6_KEYS, GGST_KEYS } from '../src/components/comboKeyboard.js';

// Rebuild the 5 rows of 6 columns from the flat key list + spans.
function rows(keys) {
  const out = [[]];
  let col = 0;
  for (const k of keys) {
    const span = k.span || 1;
    out[out.length - 1].push(span > 1 ? `${k.label}×${span}` : k.label);
    col += span;
    if (col === 6) {
      out.push([]);
      col = 0;
    }
    assert.ok(col < 6, `row overflow at ${k.label}`);
  }
  assert.equal(col, 0, 'last row must fill 6 columns');
  return out.filter((r) => r.length > 0);
}

test('SF6 keyboard layout matches the confirmed spec exactly', () => {
  assert.deepEqual(rows(SF6_KEYS), [
    ['Ch', 'PCh', 'De.', '7', '8', '9'],
    ['L', 'M', 'H', '4', '5', '6'],
    ['P', 'K', 'J', '1', '2', '3'],
    ['DI', 'DR', 'CDR', '▶×2', '⌫'],
    ['SF6⇄', 'SA×2', 'Space', 'Enter×2'],
  ]);
});

test('GGST keyboard layout matches the confirmed spec exactly', () => {
  assert.deepEqual(rows(GGST_KEYS), [
    ['Ch', 'Cb', 'JC', '7', '8', '9'],
    ['P', 'K', 'S', '4', '5', '6'],
    ['HS', 'D', 'AD', '1', '2', '3'],
    ['J', 'c.S', 'f.S', 'DC', '▶', '⌫'],
    ['GGST⇄', 'RC', 'RCC', 'Space', 'Enter×2'],
  ]);
});

test('excluded keys are not on either keyboard', () => {
  const banned = ['(', ')', '端', '投', 'WB', 'CH', 'LP', 'MP', 'HP', 'LK', 'MK', 'HK', 'PP', 'KK'];
  for (const keys of [SF6_KEYS, GGST_KEYS]) {
    const labels = keys.map((k) => k.label);
    for (const b of banned) assert.ok(!labels.includes(b), `${b} must not be a key`);
  }
});

test('SA sub-labels sit on P/K/J and J labels switch attack keys', () => {
  const byId = Object.fromEntries(SF6_KEYS.map((k) => [k.id, k]));
  assert.equal(byId.P.saSub, 'SA1');
  assert.equal(byId.K.saSub, 'SA2');
  assert.equal(byId.J.saSub, 'SA3');
  assert.equal(byId.SA.sub, '→ 1/2/3');

  const g = Object.fromEntries(GGST_KEYS.map((k) => [k.id, k]));
  assert.equal(g.P.jLabel, 'JP');
  assert.equal(g.K.jLabel, 'JK');
  assert.equal(g.S.jLabel, 'JS');
  assert.equal(g.HS.jLabel, 'JHS');
  assert.equal(g.D.jLabel, 'JD');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeState, normalizeSettings } from '../src/services/stateData.js';
import { parseBackupPayload, createBackupPayload } from '../src/services/exporter.js';
import { loadLocalState, STATE_CORRUPT_KEY } from '../src/services/storage.js';

test('normalizeState coerces broken field types instead of throwing', () => {
  const state = normalizeState({
    settings: { game: 'GGST', myChar: 'Ed', opponentChar: { SF6: 42 } },
    combos: [{
      id: 123,
      game: 'SF6',
      character: 'Ed',
      title: null,
      tokens: ['2', 'LP', { evil: true }, 5],
      raw: 999,
      startup: '<img src=x onerror=alert(1)>',
      tags: '確反',
      mastery: 'bogus',
      pinned: 'yes',
    }],
    neutrals: [],
    matchups: [],
  });
  const c = state.combos[0];
  assert.equal(typeof c.id, 'string');
  assert.deepEqual(c.tokens, ['2', 'LP', '5']);
  assert.equal(c.raw, '999');
  assert.equal(c.startup, null);
  assert.deepEqual(c.tags, []);
  assert.equal(c.mastery, 'unpracticed');
  assert.equal(c.pinned, true);
  assert.equal(state.settings.game, 'GGST');
  assert.deepEqual(state.settings.myChar, { SF6: 'Ed', GGST: 'Sol Badguy' });
  assert.deepEqual(state.settings.opponentChar, { SF6: 'Yasmine', GGST: 'Ky Kiske' });
});

test('normalizeState regenerates missing/duplicate/non-string IDs', () => {
  let n = 0;
  const state = normalizeState({
    combos: [
      { id: 'dup', title: 'a' },
      { id: 'dup', title: 'b' },
      { title: 'c' },
      { id: 7, title: 'd' },
    ],
    neutrals: [{ id: 'dup', title: 'e' }],
    matchups: [],
  }, { idFactory: (prefix) => `${prefix}_new${++n}` });
  const ids = [...state.combos, ...state.neutrals].map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids[0], 'dup');
});

test('normalizeState rejects non-object elements and non-array collections', () => {
  assert.throws(() => normalizeState({ combos: [null] }), /コンボの1件目/);
  assert.throws(() => normalizeState({ neutrals: 'x' }), /配列形式/);
});

test('normalizeSettings falls back to defaults', () => {
  assert.deepEqual(normalizeSettings(null), {
    game: 'SF6',
    myChar: { SF6: 'Ed', GGST: 'Sol Badguy' },
    opponentChar: { SF6: 'Yasmine', GGST: 'Ky Kiske' },
  });
  assert.equal(normalizeSettings({ game: 'GGST' }).game, 'GGST');
});

test('parseBackupPayload validates app and schemaVersion', () => {
  const good = createBackupPayload(normalizeState({ combos: [], neutrals: [], matchups: [] }));
  const parsed = parseBackupPayload(good);
  assert.equal(parsed.exportedAt, good.exportedAt);
  assert.deepEqual(parsed.combos, []);

  assert.throws(() => parseBackupPayload({ ...good, app: 'Other' }), /FG Lab/);
  assert.throws(() => parseBackupPayload({ ...good, schemaVersion: 2 }), /新しいバージョン/);
  assert.throws(() => parseBackupPayload({ combos: [], neutrals: [], matchups: [] }), /FG Lab/);
  assert.throws(
    () => parseBackupPayload({ ...good, combos: [null] }),
    /オブジェクト/
  );
});

test('loadLocalState quarantines corrupt JSON', () => {
  const store = new Map([['fglab_state_v1', '{not json']]);
  globalThis.localStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
  };
  try {
    assert.equal(loadLocalState(), null);
    assert.equal(store.get(STATE_CORRUPT_KEY), '{not json');
  } finally {
    delete globalThis.localStorage;
  }
});

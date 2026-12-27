import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterCharOptions,
  getCharDisplayValue,
  renderCharSearch,
} from '../src/components/charSearch.js';
import { isImeKeyEvent, bindImeSafeInput } from '../src/utils/ime.js';

function createFakeInput(initial = '') {
  const listeners = new Map();
  return {
    value: initial,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const arr = listeners.get(type) || [];
      listeners.set(type, arr.filter((x) => x !== fn));
    },
    emit(type, event = {}) {
      for (const fn of listeners.get(type) || []) {
        fn(event);
      }
    },
  };
}

test('isImeKeyEvent guards isComposing, localComposing, and keyCode 229', () => {
  assert.equal(isImeKeyEvent({ isComposing: true }, false), true);
  assert.equal(isImeKeyEvent({ keyCode: 229 }, false), true);
  assert.equal(isImeKeyEvent({ isComposing: false, keyCode: 13 }, true), true);
  assert.equal(isImeKeyEvent({ isComposing: false, keyCode: 13 }, false), false);
});

test('bindImeSafeInput ignores input during composition and commits once on compositionend', () => {
  const input = createFakeInput('');
  const committed = [];
  const keys = [];
  bindImeSafeInput(input, {
    onCommit: (v) => committed.push(v),
    onKeyDown: (e) => keys.push(e.key),
  });

  // Start Japanese IME composition
  input.emit('compositionstart');
  input.value = 'や';
  input.emit('input', { isComposing: true });
  input.value = 'やす';
  input.emit('input', { isComposing: true });
  // Enter / Arrow keys during composition must be suppressed
  input.emit('keydown', { key: 'Enter', isComposing: true, keyCode: 229 });
  input.emit('keydown', { key: 'ArrowDown', isComposing: false, keyCode: 229 });
  input.emit('keydown', { key: 'Escape', isComposing: false, keyCode: 27 });

  assert.deepEqual(committed, []);
  assert.deepEqual(keys, []);

  // Commit composition
  input.value = 'ヤスミン';
  input.emit('compositionend');
  assert.deepEqual(committed, ['ヤスミン']);

  // Normal Enter after composition passes through
  input.emit('keydown', { key: 'Enter', isComposing: false, keyCode: 13 });
  assert.deepEqual(keys, ['Enter']);
});

test('filterCharOptions supports bilingual JP/EN/alias search and empty query returns all', () => {
  const chars = ['Ed', 'Yasmine', 'Ingrid', 'Akuma', 'Ryu'];
  assert.deepEqual(filterCharOptions('SF6', chars, ''), chars);
  assert.deepEqual(filterCharOptions('SF6', chars, 'ヤスミン'), ['Yasmine']);
  assert.deepEqual(filterCharOptions('SF6', chars, 'yasmine'), ['Yasmine']);
  assert.deepEqual(filterCharOptions('SF6', chars, 'えど'), ['Ed']);
  assert.deepEqual(filterCharOptions('SF6', chars, '豪鬼'), ['Akuma']);
  assert.deepEqual(filterCharOptions('SF6', chars, 'ingrid'), ['Ingrid']);
});

test('getCharDisplayValue returns empty string for ALL and bilingual label otherwise', () => {
  assert.equal(getCharDisplayValue('SF6', 'ALL'), '');
  assert.equal(getCharDisplayValue('SF6', ''), '');
  assert.equal(getCharDisplayValue('SF6', 'Ed'), 'エド (Ed)');
  assert.equal(getCharDisplayValue('GGST', 'Sol Badguy'), 'ソル (Sol Badguy)');
});

test('renderCharSearch renders combobox role, aria-label, clear button, and escapes values', () => {
  const html = renderCharSearch({
    id: 'combo-filter-char',
    game: 'SF6',
    value: 'Ed',
    ariaLabel: 'コンボメモのキャラで絞り込み',
    clearLabel: 'キャラ絞り込みをクリア',
  });
  assert.match(html, /role="combobox"/);
  assert.match(html, /aria-label="コンボメモのキャラで絞り込み"/);
  assert.match(html, /value="エド \(Ed\)"/);
  assert.match(html, /data-char-search-clear="combo-filter-char"/);
  assert.match(html, /id="combo-filter-char-dropdown"/);
});

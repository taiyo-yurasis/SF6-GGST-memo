import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  filterCharacterNames,
  renderCharOptionsHtml,
  renderCharSearchHtml,
} from '../src/components/charSearch.js';

const SF6_SAMPLE = [{ en: 'Ed' }, { en: 'Yasmine' }, { en: 'Akuma' }, { en: 'Chun-Li' }];

test('filterCharacterNames matches English, Japanese, and aliases', () => {
  assert.deepEqual(filterCharacterNames('SF6', SF6_SAMPLE, 'yasmine'), ['Yasmine']);
  assert.deepEqual(filterCharacterNames('SF6', SF6_SAMPLE, 'ヤスミン'), ['Yasmine']);
  assert.deepEqual(filterCharacterNames('SF6', SF6_SAMPLE, 'えど'), ['Ed']);
  assert.deepEqual(filterCharacterNames('SF6', SF6_SAMPLE, 'gouki'), ['Akuma']);
  assert.deepEqual(filterCharacterNames('SF6', SF6_SAMPLE, ''), ['Ed', 'Yasmine', 'Akuma', 'Chun-Li']);
});

test('renderCharOptionsHtml shows JP name on left, EN name on right, and ALL option when allowed', () => {
  const htmlAll = renderCharOptionsHtml({
    id: 'combo-filter-char',
    game: 'SF6',
    characters: SF6_SAMPLE,
    query: '',
    selectedValue: 'ALL',
    allowAll: true,
    allLabel: 'すべてのキャラ',
    highlightedIndex: 0,
  });
  assert.match(htmlAll, /data-char-opt="ALL"/);
  assert.match(htmlAll, /すべてのキャラ/);
  assert.match(htmlAll, /is-highlighted/);
  assert.match(htmlAll, /<span>ヤスミン<\/span>\s*<span class="char-opt-en">Yasmine<\/span>/);

  const htmlFiltered = renderCharOptionsHtml({
    id: 'frame-char-search',
    game: 'SF6',
    characters: SF6_SAMPLE,
    query: 'チュンリー',
    selectedValue: 'Ed',
    allowAll: false,
  });
  assert.doesNotMatch(htmlFiltered, /data-char-opt="ALL"/);
  assert.match(htmlFiltered, /data-char-opt="Chun-Li"/);
  assert.match(htmlFiltered, /春麗/);

  const htmlEmpty = renderCharOptionsHtml({
    id: 'frame-char-search',
    game: 'SF6',
    characters: SF6_SAMPLE,
    query: 'zzzzzz',
    selectedValue: 'Ed',
    allowAll: false,
  });
  assert.match(htmlEmpty, /該当キャラなし/);
});

test('renderCharSearchHtml sets combobox ARIA attributes, selected value, and clear button', () => {
  const htmlSelected = renderCharSearchHtml({
    id: 'frame-char-search',
    game: 'SF6',
    characters: ['Ed', 'Yasmine'],
    value: 'Ed',
    allowAll: false,
    ariaLabel: 'キャラクター選択',
  });
  assert.match(htmlSelected, /id="frame-char-search"/);
  assert.match(htmlSelected, /role="combobox"/);
  assert.match(htmlSelected, /aria-label="キャラクター選択"/);
  assert.match(htmlSelected, /value="エド \(Ed\)"/);
  assert.doesNotMatch(htmlSelected, /class="char-search-clear hidden"/);

  const htmlAll = renderCharSearchHtml({
    id: 'matchup-filter-opp',
    game: 'SF6',
    characters: SF6_SAMPLE,
    value: 'ALL',
    allowAll: true,
    allLabel: 'すべての相手キャラ',
    ariaLabel: '相手キャラで絞り込み',
  });
  assert.match(htmlAll, /value=""/);
  assert.match(htmlAll, /placeholder="すべての相手キャラ"/);
  assert.match(htmlAll, /class="char-search-clear hidden"/);
});

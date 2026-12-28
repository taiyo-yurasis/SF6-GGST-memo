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

test('renderCharSearchHtml renders dropdown-only button trigger with ARIA attributes', () => {
  const htmlSelected = renderCharSearchHtml({
    id: 'frame-char-search',
    game: 'SF6',
    characters: ['Ed', 'Yasmine'],
    value: 'Ed',
    allowAll: false,
    ariaLabel: 'キャラクター選択',
  });
  assert.match(htmlSelected, /<button[\s\S]*id="frame-char-search"/);
  assert.doesNotMatch(htmlSelected, /<input/);
  assert.match(htmlSelected, /role="combobox"/);
  assert.match(htmlSelected, /aria-haspopup="listbox"/);
  assert.match(htmlSelected, /aria-label="キャラクター選択"/);
  assert.match(htmlSelected, /エド \(Ed\)/);
  assert.doesNotMatch(htmlSelected, /data-char-clear="frame-char-search"/);

  const htmlFilterAll = renderCharSearchHtml({
    id: 'matchup-filter-opp',
    game: 'SF6',
    characters: SF6_SAMPLE,
    value: 'ALL',
    allowAll: true,
    allLabel: 'すべての相手キャラ',
    ariaLabel: '相手キャラで絞り込み',
  });
  assert.match(htmlFilterAll, /すべての相手キャラ/);
  assert.match(htmlFilterAll, /is-placeholder/);
  assert.match(htmlFilterAll, /class="char-search-clear hidden"/);

  const htmlFilterSelected = renderCharSearchHtml({
    id: 'matchup-filter-opp',
    game: 'SF6',
    characters: SF6_SAMPLE,
    value: 'Ed',
    allowAll: true,
    allLabel: 'すべての相手キャラ',
    ariaLabel: '相手キャラで絞り込み',
  });
  assert.match(htmlFilterSelected, /エド \(Ed\)/);
  assert.doesNotMatch(htmlFilterSelected, /class="char-search-clear hidden"/);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupTokens, renderComboBadgesHtml } from '../src/utils/tokens.js';

const texts = (tokens) => groupTokens(tokens).map((g) => g.text);

test('direction digits + attack button form one move badge', () => {
  assert.deepEqual(texts(['2', '3', '6', 'HP']), ['236HP']);
  assert.deepEqual(texts(['2', 'MK']), ['2MK']);
  assert.deepEqual(texts(['6', '2', '3', 'K']), ['623K']);
  assert.deepEqual(texts(['2', '3', '6', '2', '3', '6', 'K']), ['236236K']);
  assert.deepEqual(texts(['2', 'LP', '▶', '2', '1', '4', 'P']), ['2LP', '▶', '214P']);
});

test('unfinished digit run is a single incomplete group', () => {
  const groups = groupTokens(['2', '3', '6']);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].text, '236');
  assert.equal(groups[0].complete, false);
  assert.equal(groups[0].start, 0);
  assert.equal(groups[0].end, 3);
});

test('connector and newline are their own groups with exact indices', () => {
  const groups = groupTokens(['2', 'MK', '▶', 'DR', '\n', '6', '6']);
  assert.deepEqual(
    groups.map((g) => [g.type, g.text, g.start, g.end]),
    [
      ['move', '2MK', 0, 2],
      ['connector', '▶', 2, 3],
      ['token', 'DR', 3, 4],
      ['newline', '', 4, 5],
      ['move', '66', 5, 7],
    ]
  );
});

test('modifiers and composite tokens are not absorbed into digit runs', () => {
  assert.deepEqual(texts(['PC', '5', 'HK', '▶', 'SA3']), ['PC', '5HK', '▶', 'SA3']);
  assert.deepEqual(texts(['2', 'de', 'MK']), ['2', 'de', 'MK']);
  assert.deepEqual(texts(['Ch', 'cS', '▶', 'fS']), ['Ch', 'cS', '▶', 'fS']);
  assert.deepEqual(texts(['JP', '▶', '2', 'S']), ['JP', '▶', '2S']);
  assert.deepEqual(texts(['dash', '▶', '前ステ']), ['dash', '▶', '前ステ']);
  assert.deepEqual(texts(['(', '2', 'MK', ')']), ['(', '2MK', ')']);
});

test('rendered badges group moves and render ▶ as a small separator', () => {
  const html = renderComboBadgesHtml(['2', '3', '6', 'HP', '▶', '2', 'MK'], '');
  assert.match(html, /tok-badge is-atk">236HP</);
  assert.match(html, /tok-badge is-atk">2MK</);
  assert.match(html, /class="tok-conn"[^>]*>▶</);
  assert.doesNotMatch(html, /tok-badge[^>]*>▶</);
});

test('rendered badges escape token text', () => {
  const html = renderComboBadgesHtml(['<img src=x onerror=alert(1)>'], '');
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /&lt;img/);
});

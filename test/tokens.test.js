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

test('SF6 strength+button grouping (new keyboard tokens)', () => {
  assert.deepEqual(texts(['2', '3', '6', 'H', 'P']), ['236HP']);
  assert.deepEqual(texts(['2', 'M', 'K']), ['2MK']);
  assert.deepEqual(texts(['2', '3', '6', 'P', 'P']), ['236PP']);
  assert.deepEqual(texts(['2', '3', '6', 'K', 'K']), ['236KK']);
  assert.deepEqual(texts(['P', 'P']), ['PP']);
  assert.deepEqual(texts(['L', 'P']), ['LP']);
  assert.deepEqual(texts(['5', 'H', 'P', '▶', '2', 'L', 'K']), ['5HP', '▶', '2LK']);
  // A completed move ends the badge; following digits start the next one.
  assert.deepEqual(texts(['2', 'M', 'K', '2', 'M', 'K']), ['2MK', '2MK']);
  // Unfinished strength stays in the pending badge.
  const pending = groupTokens(['2', 'M']);
  assert.deepEqual(pending.map((g) => [g.text, g.complete]), [['2M', false]]);
});

test('GGST button grouping', () => {
  assert.deepEqual(texts(['2', '3', '6', 'S']), ['236S']);
  assert.deepEqual(texts(['6', '2', '3', 'HS']), ['623HS']);
  assert.deepEqual(texts(['2', 'c.S', '▶', 'f.S']), ['2c.S', '▶', 'f.S']);
  assert.deepEqual(texts(['JHS', '▶', '2', 'D']), ['JHS', '▶', '2D']);
  assert.deepEqual(texts(['2', '3', '6', 'AD']), ['236AD']);
});

test('state/system/SA tokens stay single badges', () => {
  assert.deepEqual(
    texts(['Ch', '2', 'M', 'K', '▶', 'PCh', '5', 'H', 'P', '▶', 'SA3']),
    ['Ch', '2MK', '▶', 'PCh', '5HP', '▶', 'SA3']
  );
  assert.deepEqual(
    texts(['Cb', '2', 'S', '▶', 'JC', '▶', 'DC', '▶', 'RC', '▶', 'RCC']),
    ['Cb', '2S', '▶', 'JC', '▶', 'DC', '▶', 'RC', '▶', 'RCC']
  );
  assert.deepEqual(texts(['2', 'M', 'K', '▶', 'DR', '▶', 'CDR']), ['2MK', '▶', 'DR', '▶', 'CDR']);
  assert.deepEqual(texts(['De.', '2', 'M', 'K']), ['De.', '2MK']);
});

test('state and SA badge classes', () => {
  const html = renderComboBadgesHtml(['Ch', '2', 'M', 'K', '▶', 'SA1'], '');
  assert.match(html, /tok-badge is-state">Ch</);
  assert.match(html, /tok-badge is-atk">2MK</);
  assert.match(html, /tok-badge is-sa">SA1</);
});

test('投げ is a single badge and is not absorbed into digit runs', () => {
  assert.deepEqual(texts(['投げ']), ['投げ']);
  assert.deepEqual(texts(['6', '投げ']), ['6', '投げ']);
  assert.deepEqual(texts(['2', 'M', 'K', '▶', '投げ', '▶', '5', 'H', 'P']), ['2MK', '▶', '投げ', '▶', '5HP']);
  const html = renderComboBadgesHtml(['投げ', '▶', '投'], '');
  assert.match(html, /tok-badge is-sys">投げ</);
  // Legacy 投 token still renders as its own badge.
  assert.match(html, /tok-badge is-sys">投</);
});

test('space token breaks grouping and renders as a gap', async () => {
  const { serializeTokens } = await import('../src/utils/tokens.js');
  assert.deepEqual(texts(['2', 'M', 'K', ' ', '2', 'M', 'K']), ['2MK', ' ', '2MK']);
  assert.equal(serializeTokens(['2', 'M', 'K', ' ', '2', 'M', 'K']), '2MK 2MK');
  const html = renderComboBadgesHtml(['2', 'M', 'K', ' ', '5', 'H', 'P'], '');
  assert.match(html, /class="tok-space"/);
});

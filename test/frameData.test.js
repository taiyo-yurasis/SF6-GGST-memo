import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  validateFrameDataArray,
  punishThreshold,
  isPunishable,
  isSafeOnBlock,
  filterMoves,
  findFramePunishStarters,
  isPunishStarterCandidate,
  convertGgstHToHs,
} from '../src/services/frameData.js';

const entry = (over = {}) => ({
  game: 'SF6',
  version: '2026-12-17',
  character: 'Ed',
  moves: [
    {
      name: '立ち弱P', command: '5LP', category: 'normal',
      startup: 4, active: 3, recovery: 7, onHit: 4, onBlock: -1,
      guard: '上', notes: '', needsVerify: false,
    },
  ],
  ...over,
});

test('validateFrameDataArray normalizes numeric fields to number|null', () => {
  const ds = validateFrameDataArray([entry({
    moves: [{
      name: 'x', command: '5LP', category: 'normal',
      startup: '4', active: '<img src=x onerror=alert(1)>', recovery: '7',
      onHit: null, onBlock: '-6', guard: '上', notes: '', needsVerify: 0,
    }],
  })]);
  const m = ds.characters[0].moves[0];
  assert.equal(m.startup, 4);
  assert.equal(m.active, null);
  assert.equal(m.recovery, 7);
  assert.equal(m.onBlock, -6);
});

test('validateFrameDataArray rejects mixed games, duplicates, bad entries', () => {
  assert.throws(
    () => validateFrameDataArray([entry(), entry({ game: 'GGST', character: 'Sol Badguy' })]),
    /混在/
  );
  assert.throws(() => validateFrameDataArray([entry(), entry()]), /重複/);
  assert.throws(() => validateFrameDataArray([entry({ character: '  ' })]), /キャラ名/);
  assert.throws(() => validateFrameDataArray([entry({ moves: null })]), /moves/);
  assert.throws(() => validateFrameDataArray([null]), /オブジェクト/);
  assert.throws(() => validateFrameDataArray([entry({ moves: [null] })]), /技データ/);
  assert.throws(() => validateFrameDataArray([]), /配列形式/);
  assert.throws(() => validateFrameDataArray([entry({ game: 'SFV' })]), /未対応/);
});

test('punish threshold is per game', () => {
  assert.equal(punishThreshold('SF6'), -4);
  assert.equal(punishThreshold('GGST'), -5);
  assert.equal(isPunishable('SF6', -4), true);
  assert.equal(isPunishable('GGST', -4), false);
  assert.equal(isPunishable('GGST', -5), true);
  assert.equal(isPunishable('SF6', null), false);
});

test('filterMoves punish uses the game threshold', () => {
  const moves = [
    { name: 'a', command: '5P', category: 'normal', onBlock: -4, notes: '', guard: '上' },
    { name: 'b', command: '2D', category: 'normal', onBlock: -5, notes: '', guard: '下' },
    { name: 'c', command: '6D', category: 'throw', onBlock: null, notes: '', guard: '投' },
  ];
  assert.deepEqual(
    filterMoves(moves, { game: 'SF6', quick: 'punish' }).map((m) => m.name),
    ['a', 'b']
  );
  assert.deepEqual(
    filterMoves(moves, { game: 'GGST', quick: 'punish' }).map((m) => m.name),
    ['b']
  );
});

test('isSafeOnBlock and filterMoves safe follow per-game thresholds and include 0F', () => {
  // SF6: safe is -3..0 (punish is <= -4)
  assert.equal(isSafeOnBlock('SF6', -4), false);
  assert.equal(isSafeOnBlock('SF6', -3), true);
  assert.equal(isSafeOnBlock('SF6', -2), true);
  assert.equal(isSafeOnBlock('SF6', -1), true);
  assert.equal(isSafeOnBlock('SF6', 0), true);
  assert.equal(isSafeOnBlock('SF6', 1), false);
  assert.equal(isSafeOnBlock('SF6', null), false);

  // GGST: safe is -4..0 (punish is <= -5)
  assert.equal(isSafeOnBlock('GGST', -5), false);
  assert.equal(isSafeOnBlock('GGST', -4), true);
  assert.equal(isSafeOnBlock('GGST', -3), true);
  assert.equal(isSafeOnBlock('GGST', 0), true);
  assert.equal(isSafeOnBlock('GGST', 1), false);
  assert.equal(isSafeOnBlock('GGST', null), false);

  const moves = [
    { name: 'plus1', command: '5MP', category: 'normal', onBlock: 1, notes: '', guard: '上', needsVerify: false },
    { name: 'even0', command: '5LP', category: 'normal', onBlock: 0, notes: '', guard: '上', needsVerify: false },
    { name: 'm3', command: '2LP', category: 'normal', onBlock: -3, notes: '', guard: '下', needsVerify: false },
    { name: 'm4', command: '2MP', category: 'special', onBlock: -4, notes: '突進', guard: '上', needsVerify: true },
    { name: 'm5', command: '2HP', category: 'special', onBlock: -5, notes: '', guard: '上', needsVerify: false },
    { name: 'nullG', command: '6D', category: 'throw', onBlock: null, notes: '', guard: '投', needsVerify: false },
  ];

  // SF6: excludes -4 and -5, includes -3 and 0, excludes +1 and null
  assert.deepEqual(
    filterMoves(moves, { game: 'SF6', quick: 'safe' }).map((m) => m.name),
    ['even0', 'm3']
  );

  // GGST: includes -4 (even when needsVerify: true), -3, and 0; excludes -5, +1, null
  assert.deepEqual(
    filterMoves(moves, { game: 'GGST', quick: 'safe' }).map((m) => m.name),
    ['even0', 'm3', 'm4']
  );

  // AND condition with category + query
  assert.deepEqual(
    filterMoves(moves, { game: 'GGST', quick: 'safe', category: 'special', query: '突進' }).map((m) => m.name),
    ['m4']
  );
});

test('punish starter heuristics exclude non-standing moves', () => {
  const base = { category: 'normal', guard: '上', startup: 5, name: '立ちP', command: '5P', notes: '' };
  assert.equal(isPunishStarterCandidate(base), true);
  const excluded = [
    { ...base, command: 'j.P', name: 'ジャンプP' },
    { ...base, command: 'j.236K', category: 'special', name: '空中技' },
    { ...base, command: '236KK', category: 'special', name: 'バンディットリヴォルヴァー（2段目）', startup: 6 },
    { ...base, command: '5LP>MP', category: 'unique', name: 'チェーン' },
    { ...base, command: '623H~6H', category: 'special', name: '派生' },
    { ...base, command: '（OD技後に）PP', category: 'special', name: 'DDT', startup: 1 },
    { ...base, command: '632146P', category: 'special', name: 'ポチョムキンバスター', guard: '投' },
    { ...base, command: 'Reflect Projectile', category: 'special', name: 'F.D.B.（リフレクト）', startup: 1 },
    { ...base, command: '5LP', name: '[チェーンコンボ]立ち弱P', startup: 4 },
    { ...base, command: 'DI 236K', category: 'special', name: 'スタンディッパー（DI中）', startup: 7 },
    { ...base, command: '22K', category: 'special', name: 'アムネジア', startup: 3, notes: '当身成立時に飛び道具が発生' },
    { ...base, category: 'common', command: 'HP+HK', name: 'ドライブインパクト', startup: 26 },
    { ...base, command: '', name: '自動派生', startup: 6 },
    { ...base, command: '214[P/K/S]', category: 'special', name: '構え', guard: '', startup: 7 },
  ];
  for (const m of excluded) {
    assert.equal(isPunishStarterCandidate(m), false, `${m.name} [${m.command}]`);
  }
  // Kept: charge inputs, blood-level variants, SA, 1段目 first hits.
  const kept = [
    { ...base, command: '[4]6S', category: 'special', name: 'イルカさん・横（S）', startup: 7 },
    { ...base, command: '[2]8MK', category: 'special', name: '中 ジャックナイフマキシマム', startup: 6 },
    { ...base, command: 'f.S Level 3', name: '遠距離S（血気Lv3）', startup: 12 },
    { ...base, command: '214214P', category: 'sa', name: 'SA2', startup: 8 },
    { ...base, command: '6HP', category: 'unique', name: 'ダブルインパクト（1段目）', startup: 16 },
    { ...base, command: 'c.S', name: '近距離S', startup: 7 },
  ];
  for (const m of kept) {
    assert.equal(isPunishStarterCandidate(m), true, `${m.name} [${m.command}]`);
  }
});

test('bundled data: starter suggestions are standing moves only', () => {
  const load = (file) => JSON.parse(readFileSync(new URL(`../public/data/${file}`, import.meta.url), 'utf8'));
  const sf6 = load('sf6-frame-data-2026-12-17.json');
  const ggst = load('ggst-frame-data-2.04.json');
  const movesOf = (data, ch) => data.find((c) => c.character === ch).moves;

  const ed = findFramePunishStarters(movesOf(sf6, 'Ed'), -6);
  assert.ok(ed.length > 0 && ed.every((m) => !m.command.includes('j.')));

  const juri = findFramePunishStarters(movesOf(sf6, 'Juri'), -5);
  const juriCmds = juri.map((m) => m.command);
  assert.equal(new Set(juriCmds).size, juriCmds.length, 'no duplicate commands');
  assert.ok(juri.every((m) => !m.name.includes('チェーンコンボ')));

  const sol = findFramePunishStarters(movesOf(ggst, 'Sol Badguy'), -6);
  assert.ok(sol.every((m) => !m.command.includes('j.') && !m.name.includes('2段目')));

  const pot = findFramePunishStarters(movesOf(ggst, 'Potemkin'), -8);
  assert.ok(pot.every((m) => m.guard !== '投' && m.startup >= 3));
  assert.ok(!pot.some((m) => m.name.includes('F.D.B.')));
});

test('convertGgstHToHs rewrites button-position H only', () => {
  const converted = [
    ['5H', '5HS'],
    ['j.H', 'j.HS'],
    ['623H~6H', '623HS~6HS'],
    ['236[H]', '236[HS]'],
    ['236{H}', '236{HS}'],
    ['5H Level 2', '5HS Level 2'],
    ['立ちH（血気Lv1）', '立ちHS（血気Lv1）'],
    ['ヴォルカニックヴァイパー（H）', 'ヴォルカニックヴァイパー（HS）'],
    ['（H・空中）', '（HS・空中）'],
    ['5HH', '5HSHS'],
    ['6HHH', '6HSHSHS'],
    ['前HH', '前HSHS'],
    ['H', 'HS'],
    ['Hタンデムトップ', 'HSタンデムトップ'],
  ];
  for (const [input, expected] of converted) {
    assert.equal(convertGgstHToHs(input), expected, input);
    // Idempotent: converting the result again changes nothing.
    assert.equal(convertGgstHToHs(expected), expected, `idempotent: ${expected}`);
  }

  const untouched = [
    'Horn',
    'Hammer',
    'Hover Dash',
    'Howling Metron',
    'High-Pass Filter Gravity',
    '214K(HOLD)',
    '236S (2-Hit)',
    'Ball Hit',
    '蚊鉤（HS）',
    'HSグレイヴリーパー',
    'インフェルノディバイダー（HS版）',
    '5HS',
    '5HSHS',
  ];
  for (const input of untouched) {
    assert.equal(convertGgstHToHs(input), input, input);
  }
});

test('GGST normalization applies HS notation to name/command, not notes or SF6', () => {
  const ggst = validateFrameDataArray([entry({
    game: 'GGST',
    version: '2.04',
    character: 'Sol Badguy',
    moves: [{
      name: '立ちH', command: '5H', category: 'normal',
      startup: 11, active: 6, recovery: 21, onHit: 0, onBlock: -6,
      guard: '上', notes: 'HKD', needsVerify: false,
    }],
  })]);
  const gm = ggst.characters[0].moves[0];
  assert.equal(gm.name, '立ちHS');
  assert.equal(gm.command, '5HS');
  assert.equal(gm.notes, 'HKD');

  const sf6 = validateFrameDataArray([entry({
    moves: [{
      name: '立ち強P', command: '5HP', category: 'normal',
      startup: 10, active: 4, recovery: 20, onHit: 0, onBlock: -5,
      guard: '上', notes: '', needsVerify: false,
    }],
  })]);
  assert.equal(sf6.characters[0].moves[0].command, '5HP');

  // Search hits with both the HS spelling and the old H spelling.
  const moves = ggst.characters[0].moves;
  assert.equal(filterMoves(moves, { game: 'GGST', query: '5HS' }).length, 1);
  assert.equal(filterMoves(moves, { game: 'GGST', query: '5H' }).length, 1);
  assert.equal(filterMoves(moves, { game: 'GGST', query: '立ちHS' }).length, 1);
});

test('bundled GGST data: every move is fully HS-normalized after validation', () => {
  const raw = JSON.parse(readFileSync(new URL('../public/data/ggst-frame-data-2.04.json', import.meta.url), 'utf8'));
  const ds = validateFrameDataArray(raw);
  for (const c of ds.characters) {
    for (const m of c.moves) {
      assert.equal(convertGgstHToHs(m.command), m.command, `${c.character} ${m.command}`);
      assert.equal(convertGgstHToHs(m.name), m.name, `${c.character} ${m.name}`);
    }
  }
  const sol = ds.characters.find((c) => c.character === 'Sol Badguy');
  assert.ok(sol.moves.some((m) => m.name === '立ちHS' && m.command === '5HS'));
});

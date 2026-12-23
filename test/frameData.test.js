import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  validateFrameDataArray,
  punishThreshold,
  isPunishable,
  filterMoves,
  findFramePunishStarters,
  isPunishStarterCandidate,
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

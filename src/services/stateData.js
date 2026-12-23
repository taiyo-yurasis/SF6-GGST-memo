// Normalization for persisted / imported app state.
//
// Both localStorage state and backup JSON imports pass through here so that
// a malformed payload can never put the app into a state where rendering
// throws (e.g. `tags` as a string, `combos: [null]`, duplicate IDs, or a
// string `startup` that would be interpolated into HTML).

import { uid } from '../utils/dom.js';

export const DEFAULT_SETTINGS = {
  game: 'SF6',
  myChar: { SF6: 'Ed', GGST: 'Sol Badguy' },
  opponentChar: { SF6: 'Yasmine', GGST: 'Ky Kiske' },
};

const MASTERY_KEYS = new Set(['unpracticed', 'stable', 'match']);
const MAX_TOKENS = 1000;
const MAX_TAGS = 100;

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function toStr(v, fallback = '') {
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return fallback;
}

function toStrArray(v, max = MAX_TAGS) {
  if (!Array.isArray(v)) return [];
  const out = [];
  for (const item of v) {
    if (typeof item === 'string' || typeof item === 'number') out.push(String(item));
    if (out.length >= max) break;
  }
  return out;
}

/** Coerce to a finite positive number, or null (numeric strings accepted). */
export function toPositiveNumberOrNull(v) {
  const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function toGame(v) {
  return v === 'GGST' ? 'GGST' : 'SF6';
}

function toMastery(v) {
  return MASTERY_KEYS.has(v) ? v : 'unpracticed';
}

function normalizeCharMap(v, defaults) {
  const src = isPlainObject(v) ? v : {};
  return {
    SF6: typeof src.SF6 === 'string' && src.SF6 ? src.SF6 : defaults.SF6,
    GGST: typeof src.GGST === 'string' && src.GGST ? src.GGST : defaults.GGST,
  };
}

export function normalizeSettings(raw) {
  const src = isPlainObject(raw) ? raw : {};
  return {
    game: toGame(src.game),
    myChar: normalizeCharMap(src.myChar, DEFAULT_SETTINGS.myChar),
    opponentChar: normalizeCharMap(src.opponentChar, DEFAULT_SETTINGS.opponentChar),
  };
}

function makeIdAssigner(idFactory) {
  const seen = new Set();
  return (rawId, prefix) => {
    if (typeof rawId === 'string' && rawId && !seen.has(rawId)) {
      seen.add(rawId);
      return rawId;
    }
    let id = idFactory(prefix);
    while (seen.has(id)) id = idFactory(prefix);
    seen.add(id);
    return id;
  };
}

function normalizeCombo(raw, assignId) {
  return {
    id: assignId(raw.id, 'cmb'),
    game: toGame(raw.game),
    character: toStr(raw.character),
    title: toStr(raw.title),
    tokens: toStrArray(raw.tokens, MAX_TOKENS),
    raw: toStr(raw.raw),
    okiTokens: toStrArray(raw.okiTokens, MAX_TOKENS),
    okiRaw: toStr(raw.okiRaw),
    startup: toPositiveNumberOrNull(raw.startup),
    tags: toStrArray(raw.tags),
    mastery: toMastery(raw.mastery),
    pinned: Boolean(raw.pinned),
    needsVerify: Boolean(raw.needsVerify),
    notes: toStr(raw.notes),
    updatedAt: toStr(raw.updatedAt),
  };
}

function normalizeNeutral(raw, assignId) {
  return {
    id: assignId(raw.id, 'ntl'),
    game: toGame(raw.game),
    character: toStr(raw.character),
    distance: toStr(raw.distance, '中距離'),
    title: toStr(raw.title),
    body: toStr(raw.body),
    tags: toStrArray(raw.tags),
    mastery: toMastery(raw.mastery),
    pinned: Boolean(raw.pinned),
    needsVerify: Boolean(raw.needsVerify),
    updatedAt: toStr(raw.updatedAt),
  };
}

function normalizeMatchup(raw, assignId) {
  return {
    id: assignId(raw.id, 'mup'),
    game: toGame(raw.game),
    character: toStr(raw.character),
    opponent: toStr(raw.opponent),
    punishMemo: toStr(raw.punishMemo),
    gimmickMemo: toStr(raw.gimmickMemo),
    keyPoints: toStr(raw.keyPoints),
    tags: toStrArray(raw.tags),
    mastery: toMastery(raw.mastery),
    pinned: Boolean(raw.pinned),
    needsVerify: Boolean(raw.needsVerify),
    updatedAt: toStr(raw.updatedAt),
  };
}

const COLLECTIONS = [
  ['combos', 'コンボ', normalizeCombo],
  ['neutrals', '立ち回りメモ', normalizeNeutral],
  ['matchups', 'キャラ対策メモ', normalizeMatchup],
];

/**
 * Normalize a whole app state object.
 * Throws (Japanese message) when a collection is not an array or contains a
 * non-object element, so imports fail loudly instead of persisting a broken
 * state. `idFactory` is injectable for tests.
 */
export function normalizeState(raw, { idFactory = uid } = {}) {
  const src = isPlainObject(raw) ? raw : {};
  const assignId = makeIdAssigner(idFactory);
  const state = { settings: normalizeSettings(src.settings) };
  for (const [key, label, normalize] of COLLECTIONS) {
    const list = src[key] === undefined ? [] : src[key];
    if (!Array.isArray(list)) {
      throw new Error(`${label}（${key}）が配列形式ではありません。`);
    }
    state[key] = list.map((item, i) => {
      if (!isPlainObject(item)) {
        throw new Error(`${label}の${i + 1}件目がオブジェクト形式ではありません。`);
      }
      return normalize(item, assignId);
    });
  }
  return state;
}

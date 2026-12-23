import { idbGetFrameDataset, idbPutFrameDataset } from './storage.js';

export const FRAME_CATEGORIES = [
  { key: 'all', label: 'すべて' },
  { key: 'normal', label: 'normal' },
  { key: 'unique', label: 'unique' },
  { key: 'special', label: 'special' },
  { key: 'overdrive', label: 'overdrive' },
  { key: 'sa', label: 'sa' },
  { key: 'throw', label: 'throw' },
  { key: 'common', label: 'common' },
];

const BUNDLED_SF6_URL = './data/sf6-frame-data-2026-12-17.json';
const BUNDLED_GGST_URL = './data/ggst-frame-data-2.04.json';

/**
 * Validate imported frame data array matching the common SF6/GGST schema.
 */
export function validateFrameDataArray(parsed) {
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('配列形式のフレームデータJSONを指定してください。');
  }
  const first = parsed[0];
  if (!first || typeof first !== 'object' || !first.game || !first.character || !Array.isArray(first.moves)) {
    throw new Error('スキーマが一致しません（game / version / character / moves が必要です）。');
  }
  const game = String(first.game).toUpperCase();
  if (game !== 'SF6' && game !== 'GGST') {
    throw new Error(`未対応のゲーム種別です: ${first.game}（SF6 または GGST）`);
  }
  const version = String(first.version || 'unknown');
  let totalMoves = 0;
  const normalized = parsed.map((entry) => {
    const moves = Array.isArray(entry.moves) ? entry.moves : [];
    totalMoves += moves.length;
    return {
      game,
      version: String(entry.version || version),
      character: String(entry.character),
      moves: moves.map((m) => ({
        name: String(m.name ?? ''),
        command: m.command == null ? '' : String(m.command),
        category: String(m.category || 'normal'),
        startup: typeof m.startup === 'number' ? m.startup : null,
        active: m.active ?? null,
        recovery: m.recovery ?? null,
        onHit: typeof m.onHit === 'number' ? m.onHit : null,
        onBlock: typeof m.onBlock === 'number' ? m.onBlock : null,
        guard: m.guard == null ? '' : String(m.guard),
        notes: m.notes == null ? '' : String(m.notes),
        needsVerify: Boolean(m.needsVerify),
      })),
    };
  });

  return { game, version, characters: normalized, totalMoves };
}

/**
 * Load dataset for a game (checks IndexedDB first; falls back to bundled JSON for SF6 & GGST).
 */
export async function loadFrameDataset(game) {
  const cached = await idbGetFrameDataset(game);
  if (cached && Array.isArray(cached.characters) && cached.characters.length > 0) {
    return cached;
  }

  const url = game === 'SF6' ? BUNDLED_SF6_URL : (game === 'GGST' ? BUNDLED_GGST_URL : null);
  if (url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`同梱の${game}フレームデータの読み込みに失敗しました`);
    const json = await res.json();
    const validated = validateFrameDataArray(json);
    const record = {
      ...validated,
      updatedAt: new Date().toISOString(),
      source: 'bundled',
    };
    await idbPutFrameDataset(record);
    return record;
  }

  return null;
}

/**
 * Save user-imported frame data JSON into IndexedDB.
 */
export async function importFrameDatasetJson(parsedJson) {
  const validated = validateFrameDataArray(parsedJson);
  const record = {
    ...validated,
    updatedAt: new Date().toISOString(),
    source: 'imported',
  };
  await idbPutFrameDataset(record);
  return record;
}

/**
 * Filter moves with strict adherence to user spec:
 * - `onBlock: null` excluded from punish (`<= -4`) and plus (`>= 1`) filters
 * - `needsVerify: true` quick filter
 * - category filter
 * - text query across name, command, notes
 */
export function filterMoves(moves, { category = 'all', quick = 'all', query = '' } = {}) {
  const q = query.trim().toLowerCase();
  return moves.filter((m) => {
    if (category !== 'all' && m.category !== category) return false;

    if (quick === 'punish') {
      if (m.onBlock === null || m.onBlock === undefined || m.onBlock > -4) return false;
    } else if (quick === 'plus') {
      if (m.onBlock === null || m.onBlock === undefined || m.onBlock < 1) return false;
    } else if (quick === 'verify') {
      if (!m.needsVerify) return false;
    }

    if (q) {
      const hay = `${m.name} ${m.command} ${m.notes} ${m.guard}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/**
 * Find punish candidates from frame data itself for the player's character
 */
export function findFramePunishStarters(playerMoves, blockAdv) {
  if (!Array.isArray(playerMoves) || typeof blockAdv !== 'number' || blockAdv >= 0) return [];
  const gap = Math.abs(blockAdv);
  return playerMoves
    .filter((m) => {
      if (m.category === 'common' || m.category === 'throw') return false;
      if (typeof m.startup !== 'number') return false;
      return m.startup <= gap && m.startup >= 1;
    })
    .sort((a, b) => b.startup - a.startup)
    .slice(0, 6);
}

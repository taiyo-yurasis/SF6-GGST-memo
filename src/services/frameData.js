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

// Bundled dataset identity. Bump the version here (and the JSON filename)
// when shipping new bundled frame data: cached bundled copies with an older
// version are then replaced automatically. User-imported datasets are never
// overwritten by this mechanism.
export const BUNDLED_FRAME_DATA = {
  SF6: { version: '2026-12-17', url: './data/sf6-frame-data-2026-12-17.json' },
  GGST: { version: '2.04', url: './data/ggst-frame-data-2.04.json' },
};

// Fastest grounded startup is 4F in SF6 and 5F in GGST, so the punish
// threshold differs per game. Single source of truth for every view.
export const PUNISH_THRESHOLDS = { SF6: -4, GGST: -5 };

export function punishThreshold(game) {
  return PUNISH_THRESHOLDS[game] ?? PUNISH_THRESHOLDS.SF6;
}

export function isPunishable(game, onBlock) {
  return typeof onBlock === 'number' && onBlock <= punishThreshold(game);
}

/**
 * Safe on block (including even 0F): strictly better than the per-game
 * punish threshold and <= 0 (SF6: -3..0, GGST: -4..0).
 */
export function isSafeOnBlock(game, onBlock) {
  return typeof onBlock === 'number' && onBlock > punishThreshold(game) && onBlock <= 0;
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function toStr(v) {
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return '';
}

/** Numeric frame fields are number|null, never raw strings (XSS / NaN guard). */
function toNumberOrNull(v) {
  const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
  return Number.isFinite(n) ? n : null;
}

/**
 * GGST button notation: Dustloop-derived data writes the HS button as "H"
 * (5H, 立ちH, （H）). Rewrite button-position H to HS for display.
 * A button H is not part of an English word: it is neither preceded by a
 * letter (other than H itself, for HH runs) nor followed by a lowercase
 * letter or an uppercase letter other than H. That keeps Horn / Hammer /
 * Hover Dash / Howling Metron / (HOLD) / (2-Hit) intact and makes the
 * conversion idempotent on already-HS strings (蚊鉤（HS）, HSグレイヴリーパー).
 * HH runs convert per button: 5HH -> 5HSHS, 6HHH -> 6HSHSHS.
 */
export function convertGgstHToHs(text) {
  return text.replace(/H/g, (ch, offset, str) => {
    const prev = offset > 0 ? str[offset - 1] : '';
    const next = offset + 1 < str.length ? str[offset + 1] : '';
    const prevIsLetter = /[A-GI-Za-z]/.test(prev);
    const nextIsWordChar = /[a-zA-GI-Z]/.test(next);
    return !prevIsLetter && !nextIsWordChar ? 'HS' : 'H';
  });
}

function normalizeMove(m, game) {
  const name = toStr(m.name);
  const command = toStr(m.command);
  return {
    // HS notation applies to GGST only; notes are never rewritten (HKD etc).
    name: game === 'GGST' ? convertGgstHToHs(name) : name,
    command: game === 'GGST' ? convertGgstHToHs(command) : command,
    category: toStr(m.category) || 'normal',
    startup: toNumberOrNull(m.startup),
    active: toNumberOrNull(m.active),
    recovery: toNumberOrNull(m.recovery),
    onHit: toNumberOrNull(m.onHit),
    onBlock: toNumberOrNull(m.onBlock),
    guard: toStr(m.guard),
    notes: toStr(m.notes),
    needsVerify: Boolean(m.needsVerify),
  };
}

/**
 * Validate a frame data array (common SF6/GGST schema). Every entry is
 * checked: same game throughout, non-empty unique character names, moves
 * arrays of objects. Throws Japanese messages on any problem.
 */
export function validateFrameDataArray(parsed) {
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('配列形式のフレームデータJSONを指定してください。');
  }

  let game = null;
  let version = 'unknown';
  const seenCharacters = new Set();
  let totalMoves = 0;

  const normalized = parsed.map((entry, i) => {
    if (!isPlainObject(entry)) {
      throw new Error(`${i + 1}件目のキャラデータがオブジェクト形式ではありません。`);
    }
    const entryGame = typeof entry.game === 'string' ? entry.game.toUpperCase() : '';
    if (entryGame !== 'SF6' && entryGame !== 'GGST') {
      throw new Error(`${i + 1}件目のゲーム種別が未対応です: ${toStr(entry.game) || '（なし）'}（SF6 または GGST）`);
    }
    if (game === null) {
      game = entryGame;
      version = toStr(entry.version) || 'unknown';
    } else if (entryGame !== game) {
      throw new Error(`SF6とGGSTのデータが混在しています（${i + 1}件目が${entryGame}）。ゲームごとに分けて取り込んでください。`);
    }

    const character = typeof entry.character === 'string' ? entry.character.trim() : '';
    if (!character) {
      throw new Error(`${i + 1}件目のキャラ名（character）が空です。`);
    }
    if (seenCharacters.has(character)) {
      throw new Error(`キャラ「${character}」が重複しています。`);
    }
    seenCharacters.add(character);

    if (!Array.isArray(entry.moves)) {
      throw new Error(`「${character}」の技リスト（moves）が配列形式ではありません。`);
    }
    const moves = entry.moves.map((m, j) => {
      if (!isPlainObject(m)) {
        throw new Error(`「${character}」の${j + 1}件目の技データがオブジェクト形式ではありません。`);
      }
      return normalizeMove(m, entryGame);
    });
    totalMoves += moves.length;

    return {
      game,
      version: toStr(entry.version) || version,
      character,
      moves,
    };
  });

  return { game, version, characters: normalized, totalMoves };
}

/**
 * Re-validate a dataset read back from IndexedDB. Older cached records may
 * contain un-normalized values, so they go through the same validation as
 * imports before being rendered. Returns null when unusable.
 */
function normalizeCachedDataset(cached) {
  if (!cached || !Array.isArray(cached.characters) || cached.characters.length === 0) return null;
  try {
    const validated = validateFrameDataArray(cached.characters);
    return {
      ...validated,
      // Keep the record-level version/source: per-entry versions in the
      // cached copy may lag the dataset version used for staleness checks.
      version: toStr(cached.version) || validated.version,
      source: cached.source === 'imported' ? 'imported' : 'bundled',
      updatedAt: toStr(cached.updatedAt),
    };
  } catch {
    return null;
  }
}

async function fetchBundledDataset(game) {
  const bundled = BUNDLED_FRAME_DATA[game];
  const res = await fetch(bundled.url);
  if (!res.ok) throw new Error(`同梱の${game}フレームデータの読み込みに失敗しました`);
  const json = await res.json();
  const validated = validateFrameDataArray(json);
  return {
    ...validated,
    version: bundled.version,
    updatedAt: new Date().toISOString(),
    source: 'bundled',
  };
}

/**
 * Load dataset for a game.
 * - User-imported datasets are always kept as-is.
 * - Bundled caches (including legacy records without `source`) are replaced
 *   when their version differs from the bundled version.
 * - `forceBundled` ignores the cache entirely (reset-to-bundled flow).
 * Falls back to a stale cache when the bundled fetch fails (offline).
 */
export async function loadFrameDataset(game, { forceBundled = false } = {}) {
  const cached = normalizeCachedDataset(await idbGetFrameDataset(game));

  if (!forceBundled && cached) {
    if (cached.source === 'imported') return cached;
    if (cached.version === BUNDLED_FRAME_DATA[game]?.version) return cached;
    // Stale bundled cache: fall through and refresh it below.
  }

  if (!BUNDLED_FRAME_DATA[game]) return cached;

  try {
    const record = await fetchBundledDataset(game);
    await idbPutFrameDataset(record);
    return record;
  } catch (err) {
    if (cached) return cached;
    throw err;
  }
}

/** Validate an import payload and build the record (does not persist yet). */
export function prepareFrameDatasetImport(parsedJson) {
  const validated = validateFrameDataArray(parsedJson);
  return {
    ...validated,
    updatedAt: new Date().toISOString(),
    source: 'imported',
  };
}

/** Persist a prepared record. Returns whether it was actually stored. */
export async function saveFrameDatasetRecord(record) {
  return idbPutFrameDataset(record);
}

/**
 * Save user-imported frame data JSON into IndexedDB.
 * The returned record carries `persisted: false` when storage failed, so the
 * caller must not claim success in that case.
 */
export async function importFrameDatasetJson(parsedJson) {
  const record = prepareFrameDatasetImport(parsedJson);
  const persisted = await saveFrameDatasetRecord(record);
  return { ...record, persisted };
}

/**
 * Filter moves:
 * - punish quick filter uses the per-game threshold (SF6 ≤-4 / GGST ≤-5)
 * - `onBlock: null` is excluded from punish and plus filters
 * - text query across name, command, notes, guard
 */
export function filterMoves(moves, { game = 'SF6', category = 'all', quick = 'all', query = '' } = {}) {
  const q = query.trim().toLowerCase();
  return moves.filter((m) => {
    if (category !== 'all' && m.category !== category) return false;

    if (quick === 'punish') {
      if (!isPunishable(game, m.onBlock)) return false;
    } else if (quick === 'safe') {
      if (!isSafeOnBlock(game, m.onBlock)) return false;
    } else if (quick === 'plus') {
      if (typeof m.onBlock !== 'number' || m.onBlock < 1) return false;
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
 * Whether a move can be input from a standing, neutral state as a punish
 * starter. Heuristics were checked against the bundled SF6/GGST datasets:
 * air moves, chain/follow-up inputs (`>` / `~` / 2段目・派生), conditional
 * variants (command starting with （…）, [強化版] style names, state suffixes
 * like "DI 236K"), hold variants, stance/state moves (no guard attribute),
 * command throws (guard=投, consistent with excluding normal throws), and
 * 1-2F special-state moves (e.g. Potemkin F.D.B. reflect) are excluded.
 * Charge inputs like [4]6S / [2]8MK and Nagoriyuki blood-level variants
 * ("f.S Level 3", whose condition is shown in the command) are kept.
 */
export function isPunishStarterCandidate(m) {
  if (!m || typeof m.startup !== 'number' || m.startup < 3) return false;
  if (m.category === 'common' || m.category === 'throw') return false;
  if (!m.guard || m.guard === '投') return false;

  const command = m.command || '';
  const name = m.name || '';
  if (!command) return false;
  if (command.startsWith('（') || command.startsWith('※')) return false;
  if (command.includes('>') || command.includes('~')) return false;
  if (command.includes('j.') || name.includes('空中') || name.startsWith('ジャンプ')) return false;
  if (/^[[【]/.test(name)) return false;
  if (/[2-9]段目|派生|追加攻撃|自動/.test(name)) return false;
  // Counter/parry moves that only connect when the opponent attacks.
  if (/当身(成立|時)/.test(`${name} ${m.notes || ''}`)) return false;
  if (name.includes('ホールド') || name.includes('ジャスト') || command.includes('ホールド')) return false;
  if (command.includes(':') || command.includes('!') || command.includes('{')) return false;
  // Hold/stance notation, except charge inputs ([4]6, [2]8).
  if (command.includes('[') && !/^\[[0-9]\][0-9]/.test(command)) return false;
  // A space means a sequence/state condition, except blood-level variants.
  if (command.includes(' ') && !/ Level (\d|BR)$/.test(command)) return false;
  return true;
}

function starterDedupeKey(m) {
  // Collapse variants of the same input (chain-combo duplicates are already
  // excluded; this covers e.g. Nagoriyuki blood-level rows of one command).
  return (m.command || '').replace(/ Level (\d|BR)$/, '');
}

/**
 * Find punish starter candidates from the player's own frame data:
 * standing moves fast enough for the gap, largest startup first.
 */
export function findFramePunishStarters(playerMoves, blockAdv) {
  if (!Array.isArray(playerMoves) || typeof blockAdv !== 'number' || blockAdv >= 0) return [];
  const gap = Math.abs(blockAdv);
  const seen = new Set();
  return playerMoves
    .filter((m) => isPunishStarterCandidate(m) && m.startup <= gap)
    .sort((a, b) => b.startup - a.startup)
    .filter((m) => {
      const key = starterDedupeKey(m);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 6);
}

// Combo token serializer / parser using `▶` strictly as connector

export const CONNECTOR = '▶';
export const NEWLINE = '\n';
export const SPACE = ' ';

const SA_TOKENS = new Set(['SA1', 'SA2', 'SA3']);
// State tokens (counter hit / crush / delay): quiet amber badge.
const STATE_TOKENS = new Set(['Ch', 'PCh', 'Cb', 'De.', 'de', 'CH', 'PC']);
// System / drive tokens: single badge, never absorbed into a move.
const SYS_TOKENS = new Set([
  'DI', 'DR', 'CDR', 'JC', 'DC', 'RC', 'RCC',
  'WB', '投', '投げ', '端', 'パリィ',
]);
const ATK_TOKENS = new Set([
  'LP', 'MP', 'HP', 'LK', 'MK', 'HK', 'PP', 'KK',
  'P', 'K', 'S', 'HS', 'D', 'AD', 'J', 'L', 'M', 'H',
  'cS', 'fS', 'c.S', 'f.S',
  'JP', 'JK', 'JS', 'JHS', 'JD',
]);

/**
 * Classify token for visual badge styling
 */
export function getTokenClass(tok) {
  if (tok === CONNECTOR) return 'is-conn';
  if (/^[1-9]+$/.test(tok)) return 'is-dir';
  if (SA_TOKENS.has(tok)) return 'is-sa';
  if (STATE_TOKENS.has(tok)) return 'is-state';
  if (SYS_TOKENS.has(tok)) return 'is-sys';
  if (ATK_TOKENS.has(tok)) return 'is-atk';
  return 'is-note';
}

/**
 * Serialize token array (with '\n' for line breaks) into plain text string.
 * Stored inside a hidden textarea / data record.
 */
export function serializeTokens(tokens) {
  if (!Array.isArray(tokens)) return '';
  let out = '';
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === NEWLINE) {
      out += '\n';
    } else if (t === CONNECTOR) {
      out = out.trimEnd() + ' ▶ ';
    } else if (t === SPACE) {
      // Keep a single space in the raw string.
      if (out && !out.endsWith(' ') && !out.endsWith('\n')) out += ' ';
    } else {
      out += t;
    }
  }
  return out;
}

/**
 * Split flat tokens array into lines for badge preview rendering.
 * Keeps index mapping so clicking a token or line moves the cursor accurately.
 */
export function splitTokensIntoLines(tokens) {
  const lines = [[]];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === NEWLINE) {
      lines.push([]);
    } else {
      lines[lines.length - 1].push({ token: t, index: i });
    }
  }
  return lines;
}

/**
 * Remove the entire line containing the cursor position (for ⌫ swipe-left).
 * Returns { tokens, cursor }.
 */
export function clearLineAtCursor(tokens, cursor) {
  const arr = [...tokens];
  const safeCursor = Math.max(0, Math.min(cursor, arr.length));

  // Find start of current line (index right after previous '\n')
  let start = safeCursor;
  while (start > 0 && arr[start - 1] !== NEWLINE) {
    start--;
  }
  // Find end of current line (index of next '\n' or arr.length)
  let end = safeCursor;
  while (end < arr.length && arr[end] !== NEWLINE) {
    end++;
  }

  // If line has tokens, remove them; if empty and preceded by '\n', remove that '\n'
  if (end > start) {
    arr.splice(start, end - start);
    return { tokens: arr, cursor: start };
  }
  if (start > 0 && arr[start - 1] === NEWLINE) {
    arr.splice(start - 1, 1);
    return { tokens: arr, cursor: start - 1 };
  }
  return { tokens: arr, cursor: safeCursor };
}

// --- Move grouping -------------------------------------------------------
// A move badge is: [direction digits] [strength L/M/H] [button], where the
// button part can also be a doubled P/K (PP/KK = P+P / K+K, SF6 OD), a
// legacy composite token (LP/MP/HP/...), or a GGST button
// (P/K/S/HS/D/AD/JP/JK/JS/JHS/JD/c.S/f.S). Digits alone (mid-input) and
// digits+strength also form one incomplete badge ([236], [2M]).
// State/system/SA tokens are always their own badge and are never absorbed.

const STRENGTH_TOKENS = new Set(['L', 'M', 'H']);
// Buttons that can follow a strength token (SF6: LP..HK, jump J).
const STRENGTH_BUTTONS = new Set(['P', 'K', 'J']);
// Single-token attack buttons that terminate a move.
const BUTTON_TOKENS = new Set([
  'LP', 'MP', 'HP', 'LK', 'MK', 'HK', 'PP', 'KK', // legacy composites
  'P', 'K', 'S', 'HS', 'D', 'AD', 'J', // GGST buttons + SF6 bare P/K/J
  'cS', 'fS', 'c.S', 'f.S', 'JP', 'JK', 'JS', 'JHS', 'JD',
]);

function isDirectionToken(tok) {
  return /^[1-9]$/.test(tok);
}

/**
 * Try to parse a move starting at index i. Returns { parts, complete, next }
 * or null when tokens[i] cannot start a move.
 */
function parseMove(list, i) {
  const parts = [];
  let j = i;

  while (j < list.length && isDirectionToken(list[j])) {
    parts.push(list[j]);
    j += 1;
  }
  const hasDigits = parts.length > 0;

  // Strength (L/M/H) — only meaningful before a P/K/J button, but a trailing
  // strength is still part of the unfinished move ([2M_] while typing).
  if (j < list.length && STRENGTH_TOKENS.has(list[j])) {
    const after = list[j + 1];
    if (after !== undefined && STRENGTH_BUTTONS.has(after)) {
      parts.push(list[j], after);
      return { parts, complete: true, next: j + 2 };
    }
    // No button yet: keep the strength in this badge only when digits lead
    // it or it stands alone as the start of a move.
    parts.push(list[j]);
    return { parts, complete: false, next: j + 1 };
  }

  // Doubled button PP/KK from two presses (SF6 OD): P+P / K+K.
  if (
    j + 1 < list.length &&
    (list[j] === 'P' || list[j] === 'K') &&
    list[j + 1] === list[j]
  ) {
    parts.push(list[j], list[j + 1]);
    return { parts, complete: true, next: j + 2 };
  }

  if (j < list.length && BUTTON_TOKENS.has(list[j])) {
    parts.push(list[j]);
    return { parts, complete: true, next: j + 1 };
  }

  if (hasDigits) {
    // Digits only, still being input.
    return { parts, complete: false, next: j };
  }
  return null;
}

/**
 * Group a token list into display units:
 * - direction digits + optional strength + button -> one move group
 *   (unfinished input also forms one group: [236], [2M])
 * - '▶' -> connector group (rendered as a small separator, not a badge)
 * - ' ' -> space group (rendered as a small gap; breaks grouping)
 * - '\n' -> newline group
 * - everything else (state/system/SA/note) -> single-token group
 * Each group: { type, tokens, text, start, end } where start/end are token
 * indices (end exclusive), so cursor positions map onto groups exactly.
 */
export function groupTokens(tokens) {
  const list = Array.isArray(tokens) ? tokens : [];
  const groups = [];
  let i = 0;
  while (i < list.length) {
    const tok = list[i];
    if (tok === NEWLINE) {
      groups.push({ type: 'newline', tokens: [tok], text: '', start: i, end: i + 1 });
      i += 1;
    } else if (tok === CONNECTOR) {
      groups.push({ type: 'connector', tokens: [tok], text: CONNECTOR, start: i, end: i + 1 });
      i += 1;
    } else if (tok === SPACE) {
      groups.push({ type: 'space', tokens: [tok], text: SPACE, start: i, end: i + 1 });
      i += 1;
    } else {
      const move = parseMove(list, i);
      if (move) {
        groups.push({
          type: 'move',
          tokens: move.parts,
          text: move.parts.join(''),
          start: i,
          end: move.next,
          complete: move.complete,
        });
        i = move.next;
      } else {
        groups.push({
          type: 'token',
          tokens: [tok],
          text: tok,
          start: i,
          end: i + 1,
          complete: true,
        });
        i += 1;
      }
    }
  }
  return groups;
}

/** CSS class for a display group. */
export function getGroupClass(group) {
  if (group.type === 'connector') return 'is-conn';
  if (group.type === 'space') return 'is-space';
  if (group.type === 'move') {
    return group.complete ? 'is-atk' : 'is-dir';
  }
  return getTokenClass(group.tokens[0]);
}

/**
 * Render tokens as HTML badges (non-interactive display for cards / cheat sheet).
 * Direction+button sequences are grouped into single move badges and '▶'
 * renders as a small separator between badges.
 */
export function renderComboBadgesHtml(tokens, fallbackText = '') {
  const list = Array.isArray(tokens) && tokens.length > 0
    ? tokens
    : (fallbackText ? fallbackText.split(/(\n|▶|\s+)/).filter((s) => s && s !== ' ') : []);

  if (list.length === 0) return '<span class="text-muted">—</span>';

  const lines = [[]];
  for (const group of groupTokens(list)) {
    if (group.type === 'newline') {
      lines.push([]);
    } else if (group.type === 'connector') {
      lines[lines.length - 1].push('<span class="tok-conn" aria-hidden="true">▶</span>');
    } else if (group.type === 'space') {
      lines[lines.length - 1].push('<span class="tok-space" aria-hidden="true"></span>');
    } else {
      const cls = getGroupClass(group);
      lines[lines.length - 1].push(
        `<span class="tok-badge ${cls}">${escapeHtmlLight(group.text)}</span>`
      );
    }
  }

  return lines
    .map((inner) => `<div class="combo-line-badges">${inner.join('') || '<span class="text-muted" style="font-size:11px">（空行）</span>'}</div>`)
    .join('');
}

function escapeHtmlLight(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

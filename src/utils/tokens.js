// Combo token serializer / parser using `▶` strictly as connector

export const CONNECTOR = '▶';
export const NEWLINE = '\n';

const SA_TOKENS = new Set(['SA1', 'SA2', 'SA3']);
const SYS_TOKENS = new Set(['DR', 'DI', 'RC', 'Cb', 'JC', 'DC', 'WB', 'PC', 'CH', '投', '端', 'J', 'パリィ']);
const ATK_TOKENS = new Set([
  'LP', 'MP', 'HP', 'LK', 'MK', 'HK', 'PP', 'KK',
  'P', 'K', 'S', 'HS', 'D', 'cS', 'fS',
  'JP', 'JK', 'JS', 'JHS', 'JD',
]);

/**
 * Classify token for visual badge styling
 */
export function getTokenClass(tok) {
  if (tok === CONNECTOR) return 'is-conn';
  if (/^[1-9]+$/.test(tok)) return 'is-dir';
  if (SA_TOKENS.has(tok)) return 'is-sa';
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
    } else {
      const prev = tokens[i - 1];
      if (prev && prev !== NEWLINE && prev !== CONNECTOR && !/^[1-9]+$/.test(prev)) {
        out += '';
      }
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

// Attack buttons that terminate a directional input. A run of direction
// digits plus one of these renders as a single move badge (236HP, 2MK, ...).
// Composite tokens (cS/fS, JP-JD) are already single tokens and are never
// merged with preceding digits; modifiers (Ch/de/DR/SA1/...) stay separate.
const ATTACK_TOKENS = new Set([
  'LP', 'MP', 'HP', 'LK', 'MK', 'HK', 'PP', 'KK',
  'P', 'K', 'S', 'HS', 'D',
]);

const COMPOSITE_ATTACK_TOKENS = new Set([
  'cS', 'fS', 'c.S', 'f.S', 'JP', 'JK', 'JS', 'JHS', 'JD',
]);

function isDirectionToken(tok) {
  return /^[1-9]$/.test(tok);
}

/**
 * Group a token list into display units:
 * - consecutive direction digits + following attack button -> one move group
 *   (digits alone, mid-input, also form one group: [236])
 * - '▶' -> connector group (rendered as a small separator, not a badge)
 * - '\n' -> newline group
 * - everything else -> single-token group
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
    } else if (isDirectionToken(tok)) {
      const start = i;
      const parts = [];
      while (i < list.length && isDirectionToken(list[i])) {
        parts.push(list[i]);
        i += 1;
      }
      let complete = false;
      if (i < list.length && ATTACK_TOKENS.has(list[i])) {
        parts.push(list[i]);
        i += 1;
        complete = true;
      }
      groups.push({
        type: 'move',
        tokens: parts,
        text: parts.join(''),
        start,
        end: i,
        complete,
      });
    } else {
      groups.push({
        type: ATTACK_TOKENS.has(tok) || COMPOSITE_ATTACK_TOKENS.has(tok) ? 'move' : 'token',
        tokens: [tok],
        text: tok,
        start: i,
        end: i + 1,
        complete: true,
      });
      i += 1;
    }
  }
  return groups;
}

/** CSS class for a display group, reusing the existing badge palette. */
export function getGroupClass(group) {
  if (group.type === 'connector') return 'is-conn';
  if (group.type === 'move') {
    // Digits-only (still being input) keeps the direction color; a completed
    // move uses the attack color.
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

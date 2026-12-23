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

/**
 * Render tokens as HTML badges (non-interactive display for cards / cheat sheet)
 */
export function renderComboBadgesHtml(tokens, fallbackText = '') {
  const list = Array.isArray(tokens) && tokens.length > 0
    ? tokens
    : (fallbackText ? fallbackText.split(/(\n|▶|\s+)/).filter((s) => s && s !== ' ') : []);

  if (list.length === 0) return '<span class="text-muted">—</span>';

  const lines = splitTokensIntoLines(list);
  return lines
    .map((line) => {
      const inner = line
        .map(({ token }) => {
          const cls = getTokenClass(token);
          const safe = escapeHtmlLight(token);
          return `<span class="tok-badge ${cls}">${safe}</span>`;
        })
        .join('');
      return `<div class="combo-line-badges">${inner || '<span class="text-muted" style="font-size:11px">（空行）</span>'}</div>`;
    })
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

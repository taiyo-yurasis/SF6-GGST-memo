import {
  CONNECTOR,
  NEWLINE,
  SPACE,
  groupTokens,
  getGroupClass,
  serializeTokens,
  clearLineAtCursor,
} from '../utils/tokens.js';
import { esc } from '../utils/dom.js';

// Confirmed 6x5 layouts (Taiyo spec 2026-12-23). Rows must match exactly;
// `span` is the column span (default 1). The layout is fixed by the app's
// game — there is no in-keyboard game toggle.
export const SF6_KEYS = [
  // Row 1
  { id: 'Ch', label: 'Ch', kind: 'state' },
  { id: 'PCh', label: 'PCh', kind: 'state' },
  { id: 'De.', label: 'De.', kind: 'state' },
  { id: '7', label: '7', kind: 'num' },
  { id: '8', label: '8', kind: 'num' },
  { id: '9', label: '9', kind: 'num' },
  // Row 2
  { id: 'L', label: 'L', kind: 'atk' },
  { id: 'M', label: 'M', kind: 'atk' },
  { id: 'H', label: 'H', kind: 'atk' },
  { id: '4', label: '4', kind: 'num' },
  { id: '5', label: '5', kind: 'num' },
  { id: '6', label: '6', kind: 'num' },
  // Row 3 (while SA is armed, 1/2/3 show SA1/SA2/SA3 as sub-labels)
  { id: 'P', label: 'P', kind: 'atk' },
  { id: 'K', label: 'K', kind: 'atk' },
  { id: 'J', label: 'J', kind: 'atk' },
  { id: '1', label: '1', kind: 'num', saSub: 'SA1' },
  { id: '2', label: '2', kind: 'num', saSub: 'SA2' },
  { id: '3', label: '3', kind: 'num', saSub: 'SA3' },
  // Row 4
  { id: 'DI', label: 'DI', kind: 'drive' },
  { id: 'DR', label: 'DR', kind: 'drive' },
  { id: 'CDR', label: 'CDR', kind: 'drive' },
  { id: CONNECTOR, label: '▶', kind: 'conn', span: 2 },
  { id: 'DEL', label: '⌫', kind: 'del', action: 'del' },
  // Row 5
  { id: '投げ', label: '投げ', kind: 'sys' },
  { id: 'SA', label: 'SA', sub: '→ 1/2/3', kind: 'sa', span: 2, action: 'sa-arm' },
  { id: 'Space', label: 'Space', kind: 'sys', action: 'space' },
  { id: 'Enter', label: 'Enter', kind: 'enter', span: 2, action: 'newline' },
];

export const GGST_KEYS = [
  // Row 1
  { id: 'Ch', label: 'Ch', kind: 'state' },
  { id: 'Cb', label: 'Cb', kind: 'state' },
  { id: 'JC', label: 'JC', kind: 'sys' },
  { id: '7', label: '7', kind: 'num' },
  { id: '8', label: '8', kind: 'num' },
  { id: '9', label: '9', kind: 'num' },
  // Row 2 (J active: inserts JP/JK/JS; key labels stay P/K/S, frame only)
  { id: 'P', label: 'P', jLabel: 'JP', kind: 'atk' },
  { id: 'K', label: 'K', jLabel: 'JK', kind: 'atk' },
  { id: 'S', label: 'S', jLabel: 'JS', kind: 'atk' },
  { id: '4', label: '4', kind: 'num' },
  { id: '5', label: '5', kind: 'num' },
  { id: '6', label: '6', kind: 'num' },
  // Row 3 (J active: inserts JHS/JD; labels stay HS/D. AD has no J variant)
  { id: 'HS', label: 'HS', jLabel: 'JHS', kind: 'atk' },
  { id: 'D', label: 'D', jLabel: 'JD', kind: 'atk' },
  { id: 'AD', label: 'AD', kind: 'atk' },
  { id: '1', label: '1', kind: 'num' },
  { id: '2', label: '2', kind: 'num' },
  { id: '3', label: '3', kind: 'num' },
  // Row 4
  { id: 'JMOD', label: 'J', sub: '長押/2回', kind: 'sys', action: 'j-mod' },
  { id: 'c.S', label: 'c.S', kind: 'atk' },
  { id: 'f.S', label: 'f.S', kind: 'atk' },
  { id: 'DC', label: 'DC', kind: 'sys' },
  { id: CONNECTOR, label: '▶', kind: 'conn' },
  { id: 'DEL', label: '⌫', kind: 'del', action: 'del' },
  // Row 5
  { id: '投げ', label: '投げ', kind: 'sys' },
  { id: 'RC', label: 'RC', kind: 'sys' },
  { id: 'RCC', label: 'RCC', kind: 'sys' },
  { id: 'Space', label: 'Space', kind: 'sys', action: 'space' },
  { id: 'Enter', label: 'Enter', kind: 'enter', span: 2, action: 'newline' },
];

// While SA is armed, only the number keys 1/2/3 pick SA1/SA2/SA3.
export const SA_ARM_MAP = { 1: 'SA1', 2: 'SA2', 3: 'SA3' };

/**
 * Label shown on a key. J-active attack keys keep their plain label
 * (P/K/S/HS/D) and only get a frame highlight; the inserted token is
 * still the J variant (see jLabel). Only the J key itself changes label
 * when locked.
 */
export function getKeyDisplayLabel(key, { jLocked = false } = {}) {
  if (key.action === 'j-mod' && jLocked) return 'J 🔒';
  return key.label;
}

/**
 * Mount an interactive 6x5 combo keyboard instance inside `container`.
 * The layout is fixed by the app's game.
 * Returns controller { getTokens, getRaw, setTokens, destroy }.
 */
export function createComboKeyboard(container, {
  game = 'SF6',
  initialTokens = [],
  placeholder = '下の6×5キーボードで入力（トークンタップで位置移動）',
  onChange = () => {},
} = {}) {
  const kbGame = game === 'GGST' ? 'GGST' : 'SF6';
  let tokens = Array.isArray(initialTokens) ? [...initialTokens] : [];
  let cursor = tokens.length;
  let saArmed = false;

  // GGST J modifier state
  let jHeld = false;
  let jLocked = false;
  let lastJTap = 0;

  // Backspace hold/swipe state
  let delTimer = null;
  let delInterval = null;
  let delStartX = 0;
  let delSwiped = false;
  let delPointerId = null;

  const isJActive = () => kbGame === 'GGST' && (jHeld || jLocked);

  function notify() {
    const raw = serializeTokens(tokens);
    const hidden = container.querySelector('textarea.kb-hidden-input');
    if (hidden) hidden.value = raw;
    onChange(tokens, raw);
  }

  function insertToken(tok) {
    tokens.splice(cursor, 0, tok);
    cursor++;
    notify();
    render();
  }

  function deleteOneToken() {
    if (cursor <= 0) return;
    tokens.splice(cursor - 1, 1);
    cursor--;
    notify();
    renderPreview();
  }

  function clearCurrentLine() {
    const next = clearLineAtCursor(tokens, cursor);
    tokens = next.tokens;
    cursor = next.cursor;
    notify();
    renderPreview();
  }

  function clearDelTimers() {
    if (delTimer) { clearTimeout(delTimer); delTimer = null; }
    if (delInterval) { clearInterval(delInterval); delInterval = null; }
  }

  function renderPreview() {
    const preview = container.querySelector('.kb-preview');
    if (!preview) return;

    const cursorHtml = '<span class="kb-cursor-char" aria-label="カーソル">_</span>';
    const groups = groupTokens(tokens);

    // Build lines of group badges. The cursor is a blinking "_" that sits
    // between groups, at the end of an unfinished input, or inside a move
    // badge when it falls between that group's tokens (e.g. [23_6HP]).
    const lines = [{ start: 0, end: 0, parts: [] }];
    const currentLine = () => lines[lines.length - 1];

    for (const group of groups) {
      if (group.type === 'newline') {
        if (cursor === group.start) currentLine().parts.push(cursorHtml);
        currentLine().end = group.start;
        lines.push({ start: group.end, end: group.end, parts: [] });
        continue;
      }

      const line = currentLine();
      line.end = group.end;
      if (cursor === group.start) line.parts.push(cursorHtml);

      if (group.type === 'connector') {
        line.parts.push(
          `<span class="kb-conn" data-kb-group-end="${group.end}" aria-hidden="true">▶</span>`
        );
      } else if (group.type === 'space') {
        line.parts.push(
          `<span class="kb-space" data-kb-group-end="${group.end}" aria-hidden="true"></span>`
        );
      } else {
        let inner;
        if (cursor > group.start && cursor < group.end) {
          const before = group.tokens.slice(0, cursor - group.start).join('');
          const after = group.tokens.slice(cursor - group.start).join('');
          inner = `${esc(before)}${cursorHtml}${esc(after)}`;
        } else {
          inner = esc(group.text);
        }
        line.parts.push(
          `<span class="kb-tok ${getGroupClass(group)}" data-kb-group-end="${group.end}">${inner}</span>`
        );
      }
    }

    if (cursor === tokens.length) currentLine().parts.push(cursorHtml);
    if (tokens.length === 0) {
      currentLine().parts.push(
        `<span class="text-muted" style="font-size:12px">${esc(placeholder)}</span>`
      );
    }

    preview.innerHTML = lines
      .map((line) => `<div class="kb-preview-line" data-kb-line-start="${line.start}" data-kb-line-end="${line.end}">${line.parts.join('')}</div>`)
      .join('');

    // Keep cursor visible when adding many tokens
    const curEl = preview.querySelector('.kb-cursor-char');
    if (curEl) {
      curEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }

  function render() {
    const keys = kbGame === 'GGST' ? GGST_KEYS : SF6_KEYS;
    const jActive = isJActive();

    const modeInfo = saArmed
      ? '<span class="kb-mode-pill">SA待機中: 1=SA1・2=SA2・3=SA3</span>'
      : kbGame === 'GGST'
        ? (jLocked
            ? '<span class="kb-mode-pill">Jロック中</span>'
            : (jHeld
                ? '<span class="kb-mode-pill">J一時ON</span>'
                : '<span>J: 長押し一時 / ダブルタップ固定 ・ ⌫: 長押連消 / 左スワイプ1行消去</span>'))
        : '<span>SA: タップ後に1/2/3 ・ ⌫: 長押連消 / 左スワイプ1行消去</span>';

    const gridHtml = keys.map((k) => {
      const displayLabel = getKeyDisplayLabel(k, { jLocked });

      const clsList = ['kb-key'];
      if (k.kind === 'num') clsList.push('k-num');
      else if (k.kind === 'conn') clsList.push('k-conn');
      else if (k.kind === 'sa') clsList.push('k-sa-key');
      else if (k.kind === 'del') clsList.push('k-del');
      else if (k.kind === 'enter') clsList.push('k-enter');
      // state/atk/sys/drive all share the flat normal-key color.

      if (k.span && k.span > 1) clsList.push(`k-span-${k.span}`);
      if (k.action === 'sa-arm' && saArmed) clsList.push('k-sa-armed');
      if (saArmed && k.saSub) clsList.push('k-sa-target');
      if (k.action === 'j-mod' && jActive) clsList.push('k-j-active');
      if (jActive && k.jLabel) clsList.push('k-j-active');

      let subText = k.sub || '';
      if (saArmed && k.saSub) subText = k.saSub;
      if (k.action === 'j-mod') {
        subText = jLocked ? 'タップで解除' : (jHeld ? 'HOLD' : '長押/2回');
      }

      return `<button type="button" class="${clsList.join(' ')}" data-kb-key="${esc(k.id)}" data-kb-action="${esc(k.action || 'insert')}" aria-label="${esc(displayLabel)}">
        <span>${esc(displayLabel)}</span>
        ${subText ? `<span class="kb-key-sub">${esc(subText)}</span>` : ''}
      </button>`;
    }).join('');

    container.innerHTML = `
      <div class="kb-wrap">
        <textarea class="kb-hidden-input" hidden readonly>${esc(serializeTokens(tokens))}</textarea>
        <div class="kb-preview is-active" role="textbox" aria-label="コンボ入力プレビュー"></div>
        <div class="kb-status-row">
          ${modeInfo}
          <span class="text-mono">${tokens.filter((t) => t !== NEWLINE && t !== SPACE).length} tokens</span>
        </div>
        <div class="kb-grid" role="group" aria-label="${esc(kbGame)} コンボ専用キーボード">
          ${gridHtml}
        </div>
      </div>
    `;

    renderPreview();
    bindEvents();
  }

  function bindEvents() {
    const preview = container.querySelector('.kb-preview');
    if (preview) {
      preview.addEventListener('click', (e) => {
        const groupEl = e.target.closest('[data-kb-group-end]');
        if (groupEl) {
          // Tapping a move badge moves the cursor to just after that move.
          cursor = Number(groupEl.dataset.kbGroupEnd);
          renderPreview();
          return;
        }
        const lineEl = e.target.closest('[data-kb-line-end]');
        if (lineEl) {
          cursor = Number(lineEl.dataset.kbLineEnd);
          renderPreview();
          return;
        }
        cursor = tokens.length;
        renderPreview();
      });
    }

    // Keys
    container.querySelectorAll('[data-kb-key]').forEach((btn) => {
      const action = btn.dataset.kbAction;
      const keyId = btn.dataset.kbKey;

      if (action === 'del') {
        btn.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          saArmed = false;
          delPointerId = e.pointerId;
          delStartX = e.clientX;
          delSwiped = false;
          btn.classList.add('is-pressed');
          clearDelTimers();
          delTimer = setTimeout(() => {
            if (!delSwiped) {
              delInterval = setInterval(deleteOneToken, 90);
            }
          }, 380);
        });
        btn.addEventListener('pointermove', (e) => {
          if (delPointerId !== e.pointerId) return;
          if (e.clientX - delStartX <= -38 && !delSwiped) {
            delSwiped = true;
            clearDelTimers();
            clearCurrentLine();
          }
        });
        // Only the pointer that started the press can finish it, and only
        // pointerup deletes. pointerleave/pointercancel just cancel, so a
        // pointerleave arriving after pointerup (or after a long-press
        // repeat) can never delete an extra token.
        const finishDel = (e, cancel = false) => {
          if (delPointerId === null || e.pointerId !== delPointerId) return;
          btn.classList.remove('is-pressed');
          const hadInterval = Boolean(delInterval);
          clearDelTimers();
          if (!cancel && !delSwiped && !hadInterval) {
            deleteOneToken();
          }
          delPointerId = null;
          delSwiped = false;
          if (saArmed === false) render();
        };
        btn.addEventListener('pointerup', (e) => finishDel(e));
        btn.addEventListener('pointercancel', (e) => finishDel(e, true));
        btn.addEventListener('pointerleave', (e) => finishDel(e, true));
        return;
      }

      if (action === 'j-mod') {
        btn.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          const now = Date.now();
          if (jLocked) {
            // Single tap while locked -> unlock
            jLocked = false;
            jHeld = false;
            lastJTap = 0;
            render();
            return;
          }
          if (now - lastJTap < 340) {
            // Double tap -> lock J
            jLocked = true;
            jHeld = false;
            lastJTap = 0;
            render();
            return;
          }
          lastJTap = now;
          jHeld = true;
          const jPointerId = e.pointerId;
          render();
          // render() replaced the button, so listen on window for the
          // release; a second finger can still tap attack keys meanwhile.
          const endJHold = (ev) => {
            if (ev.pointerId !== jPointerId) return;
            window.removeEventListener('pointerup', endJHold);
            window.removeEventListener('pointercancel', endJHold);
            if (jHeld && !jLocked) {
              jHeld = false;
              render();
            }
          };
          window.addEventListener('pointerup', endJHold);
          window.addEventListener('pointercancel', endJHold);
        });
        return;
      }

      btn.addEventListener('click', (e) => {
        e.preventDefault();

        if (action === 'sa-arm') {
          saArmed = !saArmed;
          render();
          return;
        }

        // SA armed: 1 -> SA1, 2 -> SA2, 3 -> SA3.
        // Any other key (incl. P/K/J) disarms and falls through to
        // normal handling.
        if (saArmed) {
          saArmed = false;
          if (SA_ARM_MAP[keyId]) {
            insertToken(SA_ARM_MAP[keyId]);
            return;
          }
        }

        if (action === 'newline') {
          insertToken(NEWLINE);
          return;
        }
        if (action === 'space') {
          insertToken(SPACE);
          return;
        }
        const keysDef = kbGame === 'GGST' ? GGST_KEYS : SF6_KEYS;
        const def = keysDef.find((d) => d.id === keyId);
        const tokenToInsert = (isJActive() && def?.jLabel) ? def.jLabel : keyId;
        insertToken(tokenToInsert);
      });
    });
  }

  render();

  return {
    getTokens: () => [...tokens],
    getRaw: () => serializeTokens(tokens),
    setTokens: (next) => {
      tokens = Array.isArray(next) ? [...next] : [];
      cursor = tokens.length;
      notify();
      render();
    },
    destroy: () => {
      clearDelTimers();
      container.innerHTML = '';
    },
  };
}

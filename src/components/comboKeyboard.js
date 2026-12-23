import {
  CONNECTOR,
  NEWLINE,
  groupTokens,
  getGroupClass,
  serializeTokens,
  clearLineAtCursor,
} from '../utils/tokens.js';
import { esc } from '../utils/dom.js';

// Exact 6x5 layouts with right-aligned numpad (cols 4-6, rows 1-3)
const SF6_KEYS = [
  // Row 1
  { id: 'LP', label: 'LP', kind: 'atk' },
  { id: 'MP', label: 'MP', kind: 'atk' },
  { id: 'HP', label: 'HP', kind: 'atk' },
  { id: '7', label: '7', kind: 'num' },
  { id: '8', label: '8', kind: 'num' },
  { id: '9', label: '9', kind: 'num' },
  // Row 2
  { id: 'LK', label: 'LK', kind: 'atk' },
  { id: 'MK', label: 'MK', kind: 'atk' },
  { id: 'HK', label: 'HK', kind: 'atk' },
  { id: '4', label: '4', kind: 'num' },
  { id: '5', label: '5', kind: 'num' },
  { id: '6', label: '6', kind: 'num' },
  // Row 3 (No OD key — use PP / KK; SA opens 1/2/3 picker)
  { id: 'PP', label: 'PP', kind: 'atk' },
  { id: 'KK', label: 'KK', kind: 'atk' },
  { id: 'SA', label: 'SA', sub: '1/2/3', kind: 'special', action: 'sa-picker' },
  { id: '1', label: '1', kind: 'num' },
  { id: '2', label: '2', kind: 'num' },
  { id: '3', label: '3', kind: 'num' },
  // Row 4
  { id: 'P', label: 'P', kind: 'atk' },
  { id: 'K', label: 'K', kind: 'atk' },
  { id: 'DR', label: 'DR', kind: 'special' },
  { id: CONNECTOR, label: '▶', kind: 'conn' },
  { id: '(', label: '(', kind: 'base' },
  { id: ')', label: ')', kind: 'base' },
  // Row 5
  { id: 'DI', label: 'DI', kind: 'special' },
  { id: 'PC', label: 'PC', kind: 'base' },
  { id: '投', label: '投', kind: 'base' },
  { id: NEWLINE, label: '↵', sub: '改行', kind: 'base', action: 'newline' },
  { id: '端', label: '端', kind: 'base' },
  { id: 'DEL', label: '⌫', sub: '←全消', kind: 'del', action: 'del' },
];

// GGST Ver.2.04 6x5 layout (No IAD / FRC / DS / WA; has Cb & J hold/lock)
const GGST_KEYS = [
  // Row 1
  { id: 'P', label: 'P', jLabel: 'JP', kind: 'atk' },
  { id: 'K', label: 'K', jLabel: 'JK', kind: 'atk' },
  { id: 'S', label: 'S', jLabel: 'JS', kind: 'atk' },
  { id: '7', label: '7', kind: 'num' },
  { id: '8', label: '8', kind: 'num' },
  { id: '9', label: '9', kind: 'num' },
  // Row 2
  { id: 'HS', label: 'HS', jLabel: 'JHS', kind: 'atk' },
  { id: 'D', label: 'D', jLabel: 'JD', kind: 'atk' },
  { id: 'J', label: 'J', sub: '長押/2回', kind: 'special', action: 'j-mod' },
  { id: '4', label: '4', kind: 'num' },
  { id: '5', label: '5', kind: 'num' },
  { id: '6', label: '6', kind: 'num' },
  // Row 3 (Cb instead of WA)
  { id: 'RC', label: 'RC', kind: 'special' },
  { id: 'Cb', label: 'Cb', sub: '2.04', kind: 'special' },
  { id: 'JC', label: 'JC', kind: 'base' },
  { id: '1', label: '1', kind: 'num' },
  { id: '2', label: '2', kind: 'num' },
  { id: '3', label: '3', kind: 'num' },
  // Row 4
  { id: 'cS', label: 'cS', kind: 'atk' },
  { id: 'fS', label: 'fS', kind: 'atk' },
  { id: '投', label: '投', kind: 'base' },
  { id: CONNECTOR, label: '▶', kind: 'conn' },
  { id: '(', label: '(', kind: 'base' },
  { id: ')', label: ')', kind: 'base' },
  // Row 5
  { id: 'CH', label: 'CH', kind: 'base' },
  { id: 'WB', label: 'WB', kind: 'base' },
  { id: '端', label: '端', kind: 'base' },
  { id: NEWLINE, label: '↵', sub: '改行', kind: 'base', action: 'newline' },
  { id: 'DC', label: 'DC', kind: 'base' },
  { id: 'DEL', label: '⌫', sub: '←全消', kind: 'del', action: 'del' },
];

/**
 * Mount an interactive 6x5 combo keyboard instance inside `container`.
 * Returns controller { getTokens, getRaw, setTokens, destroy }.
 */
export function createComboKeyboard(container, {
  game = 'SF6',
  initialTokens = [],
  placeholder = '下の6×5キーボードで入力（トークンタップで位置移動）',
  onChange = () => {},
} = {}) {
  let tokens = Array.isArray(initialTokens) ? [...initialTokens] : [];
  let cursor = tokens.length;
  let saPickerOpen = false;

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

  const isJActive = () => game === 'GGST' && (jHeld || jLocked);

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
    const keys = game === 'GGST' ? GGST_KEYS : SF6_KEYS;
    const jActive = isJActive();

    const modeInfo = game === 'GGST'
      ? (jLocked
          ? '<span class="kb-mode-pill">Jロック中（JP/JK/JS/JHS/JD）</span>'
          : (jHeld
              ? '<span class="kb-mode-pill">J一時ON</span>'
              : '<span>J: 長押し一時 / ダブルタップ固定</span>'))
      : '<span>SA: 1/2/3選択 ・ ⌫: 長押連消 / 左スワイプ1行消去</span>';

    const gridHtml = keys.map((k) => {
      const displayLabel = (jActive && k.jLabel) ? k.jLabel : k.label;
      const clsList = ['kb-key'];
      if (k.kind === 'num') clsList.push('k-num');
      else if (k.kind === 'atk') clsList.push('k-atk');
      else if (k.kind === 'conn') clsList.push('k-conn');
      else if (k.kind === 'special') clsList.push('k-special');
      else if (k.kind === 'del') clsList.push('k-del');

      if (k.action === 'j-mod' && jActive) clsList.push('k-j-active');
      if (jActive && k.jLabel) clsList.push('k-j-active');

      const subText = k.action === 'j-mod'
        ? (jLocked ? 'LOCK' : (jHeld ? 'HOLD' : '長押/2回'))
        : (k.sub || '');

      return `<button type="button" class="${clsList.join(' ')}" data-kb-key="${esc(k.id)}" data-kb-action="${esc(k.action || 'insert')}" aria-label="${esc(displayLabel)}">
        <span>${esc(displayLabel)}</span>
        ${subText ? `<span class="kb-key-sub">${esc(subText)}</span>` : ''}
      </button>`;
    }).join('');

    const saOverlay = saPickerOpen
      ? `<div class="kb-sa-popover" role="dialog" aria-label="SA選択">
          <div class="kb-sa-title">SAを選択</div>
          <div class="kb-sa-btns">
            <button type="button" class="kb-sa-btn" data-sa-pick="SA1">SA1</button>
            <button type="button" class="kb-sa-btn" data-sa-pick="SA2">SA2</button>
            <button type="button" class="kb-sa-btn" data-sa-pick="SA3">SA3</button>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-sa-cancel="1">キャンセル</button>
        </div>`
      : '';

    container.innerHTML = `
      <div class="kb-wrap">
        <textarea class="kb-hidden-input" hidden readonly>${esc(serializeTokens(tokens))}</textarea>
        <div class="kb-preview is-active" role="textbox" aria-label="コンボ入力プレビュー"></div>
        <div class="kb-status-row">
          ${modeInfo}
          <span class="text-mono">${tokens.filter((t) => t !== NEWLINE).length} tokens</span>
        </div>
        <div class="kb-grid" role="group" aria-label="${esc(game)} コンボ専用キーボード">
          ${gridHtml}
          ${saOverlay}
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

    // SA picker overlay
    container.querySelectorAll('[data-sa-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.saPick;
        saPickerOpen = false;
        insertToken(val);
      });
    });
    const saCancel = container.querySelector('[data-sa-cancel]');
    if (saCancel) {
      saCancel.addEventListener('click', () => {
        saPickerOpen = false;
        render();
      });
    }

    // Keys
    container.querySelectorAll('[data-kb-key]').forEach((btn) => {
      const action = btn.dataset.kbAction;
      const keyId = btn.dataset.kbKey;

      if (action === 'del') {
        btn.addEventListener('pointerdown', (e) => {
          e.preventDefault();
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
          render();
        });
        const endJHold = () => {
          if (jHeld && !jLocked) {
            jHeld = false;
            render();
          }
        };
        btn.addEventListener('pointerup', endJHold);
        btn.addEventListener('pointercancel', endJHold);
        return;
      }

      btn.addEventListener('click', (e) => {
        e.preventDefault();
        if (action === 'sa-picker') {
          saPickerOpen = true;
          render();
          return;
        }
        if (action === 'newline') {
          insertToken(NEWLINE);
          return;
        }
        const keysDef = game === 'GGST' ? GGST_KEYS : SF6_KEYS;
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

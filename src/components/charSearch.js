import { esc, icons } from '../utils/dom.js';
import {
  formatCharLabel,
  getCharShortJp,
  matchCharacterQuery,
} from '../data/characters.js';

/**
 * Filter character list (array of English names or { en } objects)
 * using bilingual/alias matching. Returns normalized array of English names.
 */
export function filterCharacterNames(game, characters, rawQuery) {
  const list = (characters || []).map((c) => (typeof c === 'string' ? c : c.en)).filter(Boolean);
  return list.filter((en) => matchCharacterQuery(game, en, rawQuery));
}

/**
 * Render dropdown option HTML for the shared character selector.
 * - `allowAll`: when true and query is empty, prepends an "ALL" option.
 * - Keeps JP name on the left and EN name on the right (`.char-opt-en`).
 */
export function renderCharOptionsHtml({
  id,
  game,
  characters,
  query = '',
  selectedValue = '',
  allowAll = false,
  allLabel = 'すべてのキャラ',
  highlightedIndex = -1,
}) {
  const trimmed = (query || '').trim();
  const matches = filterCharacterNames(game, characters, trimmed);
  const items = [];

  if (allowAll && !trimmed) {
    items.push({ value: 'ALL', label: allLabel, sub: 'ALL' });
  }

  for (const en of matches) {
    items.push({
      value: en,
      label: getCharShortJp(game, en),
      sub: en,
    });
  }

  if (items.length === 0) {
    return `<div class="char-opt text-muted" role="presentation">該当キャラなし</div>`;
  }

  return items
    .map((item, idx) => {
      const isSelected = item.value === 'ALL'
        ? (!selectedValue || selectedValue === 'ALL')
        : selectedValue === item.value;
      const isHighlighted = idx === highlightedIndex;
      const cls = [
        'char-opt',
        isSelected ? 'active' : '',
        isHighlighted ? 'is-highlighted' : '',
      ].filter(Boolean).join(' ');
      const optId = `${id}-opt-${idx}`;
      return `
        <button
          type="button"
          class="${cls}"
          id="${esc(optId)}"
          role="option"
          aria-selected="${isSelected ? 'true' : 'false'}"
          data-char-opt="${esc(item.value)}"
          data-char-opt-idx="${idx}"
        >
          <span>${esc(item.label)}</span>
          <span class="char-opt-en">${esc(item.sub)}</span>
        </button>
      `;
    })
    .join('');
}

const chevronSvg = () => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>`;

/**
 * Render the shared dropdown-only character selector HTML (no text input).
 * Tapping the trigger opens the bilingual character dropdown list without
 * invoking the software keyboard on mobile/iPad.
 */
export function renderCharSearchHtml({
  id,
  game,
  characters,
  value = '',
  allowAll = false,
  allLabel = 'すべてのキャラ',
  ariaLabel = 'キャラクター選択',
  dropdownOpen = false,
  query = '',
  wrapClass = '',
}) {
  const isAll = allowAll && (!value || value === 'ALL');
  const displayLabel = isAll ? allLabel : (formatCharLabel(game, value) || allLabel);
  const showClear = allowAll && !isAll;
  const listboxId = `${id}-listbox`;

  const optionsHtml = renderCharOptionsHtml({
    id,
    game,
    characters,
    query,
    selectedValue: value,
    allowAll,
    allLabel,
  });

  return `
    <div class="char-search-wrap ${esc(wrapClass)}" data-char-search-wrap="${esc(id)}">
      <div class="char-search-input-wrap">
        <button
          type="button"
          class="input char-search-trigger ${isAll ? 'is-placeholder' : ''} ${dropdownOpen ? 'is-open' : ''}"
          id="${esc(id)}"
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded="${dropdownOpen ? 'true' : 'false'}"
          aria-controls="${esc(listboxId)}"
          aria-label="${esc(ariaLabel)}"
        >
          <span class="char-search-trigger-label" data-char-label="${esc(id)}">${esc(displayLabel)}</span>
        </button>
        <span class="char-search-chevron ${showClear ? 'hidden' : ''}" data-char-chevron="${esc(id)}" aria-hidden="true">${chevronSvg()}</span>
        ${allowAll ? `
          <button
            type="button"
            class="char-search-clear ${showClear ? '' : 'hidden'}"
            data-char-clear="${esc(id)}"
            aria-label="${esc(`${allLabel}に戻す`)}"
            tabindex="-1"
          >${icons.close()}</button>
        ` : ''}
      </div>
      <div
        class="char-dropdown ${dropdownOpen ? '' : 'hidden'}"
        id="${esc(listboxId)}"
        role="listbox"
        aria-label="${esc(ariaLabel)}候補"
      >${optionsHtml}</div>
    </div>
  `;
}

// Registry so outside-click handler in main.js can close any open dropdown
// without leaking document listeners across tab re-renders.
const closeHandlers = new WeakMap();

export function closeCharSearchWrap(wrap) {
  const fn = wrap ? closeHandlers.get(wrap) : null;
  if (fn) fn();
}

export function closeAllCharSearches(exceptWrap = null) {
  document.querySelectorAll('[data-char-search-wrap]').forEach((wrap) => {
    if (wrap !== exceptWrap) closeCharSearchWrap(wrap);
  });
}

/**
 * Attach dropdown-only open/close, clear button (when allowAll), and keyboard
 * navigation (ArrowUp / ArrowDown / Enter / Space / Escape).
 */
export function attachCharSearch(triggerId, {
  game,
  characters,
  value = '',
  allowAll = false,
  allLabel = 'すべてのキャラ',
  onSelect,
}) {
  const trigger = document.getElementById(triggerId);
  if (!trigger) return null;
  const wrap = trigger.closest('[data-char-search-wrap]');
  const dropdown = document.getElementById(`${triggerId}-listbox`);
  const labelEl = wrap?.querySelector(`[data-char-label="${triggerId}"]`);
  const chevronEl = wrap?.querySelector(`[data-char-chevron="${triggerId}"]`);
  const clearBtn = wrap?.querySelector(`[data-char-clear="${triggerId}"]`);
  if (!wrap || !dropdown) return null;

  let currentValue = allowAll ? (value || 'ALL') : (value || '');
  let isOpen = false;
  let highlightedIndex = -1;
  let blurTimer = null;

  const getOptionEls = () => Array.from(dropdown.querySelectorAll('[data-char-opt]'));

  const syncDisplay = () => {
    const isAll = allowAll && (!currentValue || currentValue === 'ALL');
    const text = isAll ? allLabel : (formatCharLabel(game, currentValue) || allLabel);
    if (labelEl) labelEl.textContent = text;
    trigger.classList.toggle('is-placeholder', isAll);
    const showClear = allowAll && !isAll;
    if (clearBtn) clearBtn.classList.toggle('hidden', !showClear);
    if (chevronEl) chevronEl.classList.toggle('hidden', showClear);
  };

  const syncAriaExpanded = () => {
    trigger.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    trigger.classList.toggle('is-open', isOpen);
    if (!isOpen || highlightedIndex < 0) {
      trigger.removeAttribute('aria-activedescendant');
    } else {
      trigger.setAttribute('aria-activedescendant', `${triggerId}-opt-${highlightedIndex}`);
    }
  };

  const renderOptions = () => {
    dropdown.innerHTML = renderCharOptionsHtml({
      id: triggerId,
      game,
      characters,
      query: '',
      selectedValue: currentValue,
      allowAll,
      allLabel,
      highlightedIndex,
    });
    syncAriaExpanded();
  };

  const updateHighlight = (nextIdx, scroll = true) => {
    const opts = getOptionEls();
    if (opts.length === 0) {
      highlightedIndex = -1;
      syncAriaExpanded();
      return;
    }
    if (nextIdx < 0) nextIdx = opts.length - 1;
    if (nextIdx >= opts.length) nextIdx = 0;
    highlightedIndex = nextIdx;
    opts.forEach((el, idx) => {
      el.classList.toggle('is-highlighted', idx === highlightedIndex);
    });
    if (scroll) {
      opts[highlightedIndex]?.scrollIntoView({ block: 'nearest' });
    }
    syncAriaExpanded();
  };

  const openDropdown = () => {
    closeAllCharSearches(wrap);
    isOpen = true;
    highlightedIndex = -1;
    dropdown.classList.remove('hidden');
    renderOptions();
    // Scroll currently selected option into view for convenience
    const activeOpt = dropdown.querySelector('.char-opt.active');
    if (activeOpt) activeOpt.scrollIntoView({ block: 'nearest' });
  };

  const closeDropdown = () => {
    clearTimeout(blurTimer);
    isOpen = false;
    highlightedIndex = -1;
    dropdown.classList.add('hidden');
    syncAriaExpanded();
  };

  const commitSelect = (selected, { source = 'pick' } = {}) => {
    clearTimeout(blurTimer);
    currentValue = allowAll ? (selected || 'ALL') : selected;
    syncDisplay();
    if (source === 'clear') {
      openDropdown();
    } else {
      closeDropdown();
    }
    if (typeof onSelect === 'function') {
      onSelect(currentValue, { source, trigger });
    }
  };

  closeHandlers.set(wrap, closeDropdown);

  trigger.addEventListener('click', () => {
    clearTimeout(blurTimer);
    if (isOpen) {
      closeDropdown();
    } else {
      openDropdown();
    }
  });

  trigger.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        openDropdown();
        const opts = getOptionEls();
        const activeIdx = opts.findIndex((el) => el.classList.contains('active'));
        updateHighlight(activeIdx >= 0 ? activeIdx : 0);
      } else {
        updateHighlight(highlightedIndex + 1);
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) {
        openDropdown();
        const opts = getOptionEls();
        const activeIdx = opts.findIndex((el) => el.classList.contains('active'));
        updateHighlight(activeIdx >= 0 ? activeIdx : opts.length - 1);
      } else {
        updateHighlight(highlightedIndex - 1);
      }
      return;
    }

    if (e.key === 'Enter' || e.key === ' ') {
      if (isOpen && highlightedIndex >= 0) {
        const opts = getOptionEls();
        const targetEl = opts[highlightedIndex];
        if (targetEl) {
          e.preventDefault();
          commitSelect(targetEl.dataset.charOpt, { source: 'keyboard' });
        }
      }
      return;
    }

    if (e.key === 'Escape') {
      if (isOpen) {
        e.preventDefault();
        closeDropdown();
      }
    }
  });

  trigger.addEventListener('blur', () => {
    blurTimer = setTimeout(() => {
      if (!trigger.isConnected) return;
      if (wrap.contains(document.activeElement)) return;
      closeDropdown();
    }, 120);
  });

  dropdown.addEventListener('mousedown', (e) => {
    if (e.target.closest('[data-char-opt]')) {
      e.preventDefault();
    }
  });

  dropdown.addEventListener('click', (e) => {
    const opt = e.target.closest('[data-char-opt]');
    if (!opt) return;
    commitSelect(opt.dataset.charOpt, { source: 'click' });
  });

  if (clearBtn) {
    clearBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
    });
    clearBtn.addEventListener('click', () => {
      clearTimeout(blurTimer);
      trigger.focus();
      commitSelect('ALL', { source: 'clear' });
    });
  }

  return {
    close: closeDropdown,
    setValue: (nextVal) => {
      currentValue = allowAll ? (nextVal || 'ALL') : (nextVal || '');
      syncDisplay();
      closeDropdown();
    },
  };
}

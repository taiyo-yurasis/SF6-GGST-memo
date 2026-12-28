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
 * Render suggestion list HTML for the shared character search combobox.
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

/**
 * Render the shared character search combobox HTML.
 */
export function renderCharSearchHtml({
  id,
  game,
  characters,
  value = '',
  allowAll = false,
  allLabel = 'すべてのキャラ',
  placeholder = '',
  ariaLabel = 'キャラクター選択',
  dropdownOpen = false,
  query = '',
  wrapClass = '',
}) {
  const isAll = allowAll && (!value || value === 'ALL');
  const displayValue = isAll ? '' : formatCharLabel(game, value);
  const resolvedPlaceholder = placeholder || (allowAll ? allLabel : 'キャラ検索（例: エド / Ed / ヤスミン）');
  const listboxId = `${id}-listbox`;
  const hasValue = Boolean(displayValue);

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
        <input
          class="input char-search-input"
          id="${esc(id)}"
          type="text"
          inputmode="search"
          enterkeyhint="search"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded="${dropdownOpen ? 'true' : 'false'}"
          aria-controls="${esc(listboxId)}"
          aria-label="${esc(ariaLabel)}"
          placeholder="${esc(resolvedPlaceholder)}"
          value="${esc(displayValue)}"
        />
        <button
          type="button"
          class="char-search-clear ${hasValue ? '' : 'hidden'}"
          data-char-clear="${esc(id)}"
          aria-label="${esc(allowAll ? `${allLabel}に戻す` : '入力をクリア')}"
          tabindex="-1"
        >${icons.close()}</button>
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

// Registry so outside-click handler in main.js can close any open combobox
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
 * Attach IME-safe bilingual search, clear button, and keyboard navigation
 * (ArrowUp / ArrowDown / Enter / Escape) to a rendered charSearch combobox.
 */
export function attachCharSearch(inputId, {
  game,
  characters,
  value = '',
  allowAll = false,
  allLabel = 'すべてのキャラ',
  onSelect,
}) {
  const input = document.getElementById(inputId);
  if (!input) return null;
  const wrap = input.closest('[data-char-search-wrap]');
  const dropdown = document.getElementById(`${inputId}-listbox`);
  const clearBtn = wrap?.querySelector(`[data-char-clear="${inputId}"]`);
  if (!wrap || !dropdown) return null;

  let currentValue = allowAll ? (value || 'ALL') : (value || '');
  let isOpen = false;
  let isComposing = false;
  let hasEdited = false;
  let highlightedIndex = -1;
  let lastQuery = null;
  let blurTimer = null;

  const getDisplayText = () => {
    if (allowAll && (!currentValue || currentValue === 'ALL')) return '';
    return currentValue ? formatCharLabel(game, currentValue) : '';
  };

  const getActiveQuery = () => (hasEdited ? input.value : '');

  const getOptionEls = () => Array.from(dropdown.querySelectorAll('[data-char-opt]'));

  const syncClearBtn = () => {
    if (!clearBtn) return;
    const show = input.value.length > 0 || (allowAll && currentValue && currentValue !== 'ALL');
    clearBtn.classList.toggle('hidden', !show);
  };

  const syncAriaExpanded = () => {
    input.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    if (!isOpen || highlightedIndex < 0) {
      input.removeAttribute('aria-activedescendant');
    } else {
      input.setAttribute('aria-activedescendant', `${inputId}-opt-${highlightedIndex}`);
    }
  };

  const renderOptions = (query) => {
    dropdown.innerHTML = renderCharOptionsHtml({
      id: inputId,
      game,
      characters,
      query,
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
    if (!isOpen) {
      isOpen = true;
      dropdown.classList.remove('hidden');
    }
    const q = getActiveQuery();
    lastQuery = q;
    highlightedIndex = -1;
    renderOptions(q);
  };

  const closeDropdown = ({ restoreValue = true } = {}) => {
    clearTimeout(blurTimer);
    isOpen = false;
    highlightedIndex = -1;
    hasEdited = false;
    lastQuery = null;
    dropdown.classList.add('hidden');
    if (restoreValue && !isComposing) {
      const target = getDisplayText();
      if (input.value !== target) input.value = target;
    }
    syncClearBtn();
    syncAriaExpanded();
  };

  const commitSelect = (selected, { source = 'pick' } = {}) => {
    clearTimeout(blurTimer);
    currentValue = allowAll ? (selected || 'ALL') : selected;
    hasEdited = false;
    lastQuery = null;
    const display = getDisplayText();
    if (!isComposing && input.value !== display) {
      input.value = display;
    }
    syncClearBtn();
    if (source !== 'clear') {
      closeDropdown({ restoreValue: false });
    } else {
      isOpen = true;
      lastQuery = '';
      dropdown.classList.remove('hidden');
      highlightedIndex = -1;
      renderOptions('');
    }
    if (typeof onSelect === 'function') {
      onSelect(currentValue, { source, input });
    }
  };

  const applyFilter = () => {
    if (!input.isConnected) return;
    hasEdited = true;
    const q = input.value;
    syncClearBtn();
    if (q === lastQuery && isOpen) return;
    lastQuery = q;
    if (!isOpen) {
      isOpen = true;
      dropdown.classList.remove('hidden');
    }
    highlightedIndex = -1;
    renderOptions(q);
  };

  closeHandlers.set(wrap, () => closeDropdown({ restoreValue: true }));

  input.addEventListener('focus', () => {
    clearTimeout(blurTimer);
    closeAllCharSearches(wrap);
    if (!isOpen) {
      hasEdited = false;
      openDropdown();
    }
  });

  input.addEventListener('click', () => {
    clearTimeout(blurTimer);
    if (!isOpen) {
      closeAllCharSearches(wrap);
      hasEdited = false;
      openDropdown();
    }
  });

  input.addEventListener('compositionstart', () => {
    isComposing = true;
  });

  input.addEventListener('compositionend', () => {
    isComposing = false;
    applyFilter();
  });

  input.addEventListener('input', (e) => {
    if (isComposing || e.isComposing) return;
    applyFilter();
  });

  input.addEventListener('keydown', (e) => {
    if (isComposing || e.isComposing || e.keyCode === 229) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        openDropdown();
        updateHighlight(0);
      } else {
        updateHighlight(highlightedIndex + 1);
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) {
        openDropdown();
        updateHighlight(getOptionEls().length - 1);
      } else {
        updateHighlight(highlightedIndex - 1);
      }
      return;
    }

    if (e.key === 'Enter') {
      if (!isOpen) return;
      const opts = getOptionEls();
      if (opts.length === 0) return;
      let targetEl = highlightedIndex >= 0 ? opts[highlightedIndex] : null;
      if (!targetEl && hasEdited) {
        targetEl = opts[0];
      }
      if (targetEl) {
        e.preventDefault();
        commitSelect(targetEl.dataset.charOpt, { source: 'keyboard' });
      }
      return;
    }

    if (e.key === 'Escape') {
      if (isOpen) {
        e.preventDefault();
        closeDropdown({ restoreValue: true });
      }
    }
  });

  input.addEventListener('blur', () => {
    if (isComposing) return;
    blurTimer = setTimeout(() => {
      if (!input.isConnected || isComposing) return;
      if (wrap.contains(document.activeElement)) return;
      closeDropdown({ restoreValue: true });
    }, 120);
  });

  // Prevent input blur when tapping/clicking dropdown options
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
      isComposing = false;
      input.value = '';
      hasEdited = true;
      lastQuery = '';
      syncClearBtn();
      input.focus();
      if (allowAll) {
        if (currentValue !== 'ALL') {
          commitSelect('ALL', { source: 'clear' });
        } else {
          openDropdown();
        }
      } else {
        openDropdown();
      }
    });
  }

  return {
    close: () => closeDropdown({ restoreValue: true }),
    setValue: (nextVal) => {
      currentValue = allowAll ? (nextVal || 'ALL') : (nextVal || '');
      closeDropdown({ restoreValue: true });
    },
  };
}

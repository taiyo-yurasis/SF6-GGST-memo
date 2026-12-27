import { esc } from '../utils/dom.js';
import { isImeKeyEvent } from '../utils/ime.js';
import { formatCharLabel, getCharShortJp, matchCharacterQuery } from '../data/characters.js';

/**
 * Filter character list using bilingual EN/JP/alias matching.
 * `chars` is an array of English character name strings.
 */
export function filterCharOptions(game, chars, rawQuery) {
  const list = Array.isArray(chars) ? chars : [];
  const q = (rawQuery || '').trim();
  if (!q) return [...list];
  return list.filter((en) => matchCharacterQuery(game, en, q));
}

/**
 * Format the value displayed inside the search input for a selected character.
 */
export function getCharDisplayValue(game, value) {
  if (!value || value === 'ALL') return '';
  return formatCharLabel(game, value);
}

/**
 * Render HTML for a reusable bilingual character search combobox.
 */
export function renderCharSearch({
  id,
  game,
  value = '',
  placeholder = 'キャラ検索（日/英）',
  ariaLabel = 'キャラクターを検索して選択',
  allowClear = true,
  clearLabel = '選択をクリア',
} = {}) {
  const displayValue = getCharDisplayValue(game, value);
  const hasDisplay = Boolean(displayValue);

  return `
    <div class="char-search-wrap" data-char-search-wrap="${esc(id)}">
      <div class="char-search-input-box">
        <input
          class="input char-search-input ${allowClear ? 'has-clear' : ''}"
          id="${esc(id)}"
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded="false"
          aria-controls="${esc(id)}-dropdown"
          aria-label="${esc(ariaLabel)}"
          autocomplete="off"
          spellcheck="false"
          placeholder="${esc(placeholder)}"
          value="${esc(displayValue)}"
          data-char-search-input="1"
        />
        ${allowClear ? `
          <button
            type="button"
            class="char-search-clear ${hasDisplay ? '' : 'hidden'}"
            id="${esc(id)}-clear"
            data-char-search-clear="${esc(id)}"
            aria-label="${esc(clearLabel)}"
            title="${esc(clearLabel)}"
          >×</button>
        ` : ''}
      </div>
      <div
        class="char-dropdown hidden"
        id="${esc(id)}-dropdown"
        role="listbox"
        aria-label="${esc(ariaLabel)}の候補"
        data-char-search-dropdown="${esc(id)}"
      ></div>
    </div>
  `;
}

/**
 * Bind interactive dropdown, IME-safe filtering, keyboard navigation (↑↓EnterEsc),
 * outside click close, and clear button behavior to a rendered charSearch element.
 */
export function bindCharSearch({
  id,
  game,
  getChars,
  getValue,
  allowAll = false,
  allLabel = 'すべてのキャラ',
  onSelect,
} = {}) {
  const input = document.getElementById(id);
  const dropdown = document.getElementById(`${id}-dropdown`);
  const clearBtn = document.getElementById(`${id}-clear`);
  const wrap = input?.closest('.char-search-wrap');
  if (!input || !dropdown || !wrap) return () => {};

  let isComposing = false;
  let isOpen = false;
  let activeIndex = -1;
  let currentItems = [];

  const updateClearVisibility = () => {
    if (!clearBtn) return;
    clearBtn.classList.toggle('hidden', input.value.length === 0);
  };

  const setExpanded = (open) => {
    isOpen = open;
    dropdown.classList.toggle('hidden', !open);
    input.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (!open) {
      input.removeAttribute('aria-activedescendant');
    }
  };

  const syncHighlight = () => {
    const optEls = dropdown.querySelectorAll('[data-char-opt-value]');
    optEls.forEach((el, idx) => {
      const highlighted = idx === activeIndex;
      el.classList.toggle('is-highlighted', highlighted);
      if (highlighted) {
        input.setAttribute('aria-activedescendant', el.id);
        el.scrollIntoView({ block: 'nearest' });
      }
    });
    if (activeIndex < 0) {
      input.removeAttribute('aria-activedescendant');
    }
  };

  const renderDropdown = (query) => {
    const selected = getValue ? getValue() : '';
    const chars = getChars ? getChars() : [];
    const matched = filterCharOptions(game, chars, query);
    const trimmed = (query || '').trim();

    currentItems = [];
    if (allowAll && !trimmed) {
      currentItems.push({ value: 'ALL', label: allLabel, en: '' });
    }
    for (const en of matched) {
      currentItems.push({ value: en, label: getCharShortJp(game, en), en });
    }

    if (currentItems.length === 0) {
      dropdown.innerHTML = `<div class="char-opt text-muted" role="presentation">該当キャラなし</div>`;
      activeIndex = -1;
      input.removeAttribute('aria-activedescendant');
      return;
    }

    if (activeIndex >= currentItems.length) activeIndex = 0;

    dropdown.innerHTML = currentItems.map((item, idx) => {
      const isSelected = selected === item.value || (item.value === 'ALL' && (!selected || selected === 'ALL'));
      const optId = `${id}-opt-${idx}`;
      return `
        <button
          type="button"
          id="${esc(optId)}"
          role="option"
          aria-selected="${isSelected ? 'true' : 'false'}"
          class="char-opt ${isSelected ? 'active' : ''} ${idx === activeIndex ? 'is-highlighted' : ''}"
          data-char-opt-value="${esc(item.value)}"
        >
          <span>${esc(item.label)}</span>
          ${item.en ? `<span class="char-opt-en">${esc(item.en)}</span>` : ''}
        </button>
      `;
    }).join('');
  };

  const openList = (query = '') => {
    renderDropdown(query);
    activeIndex = -1;
    syncHighlight();
    setExpanded(true);
  };

  const restoreDisplay = () => {
    if (isComposing) return;
    const selected = getValue ? getValue() : '';
    input.value = getCharDisplayValue(game, selected);
    updateClearVisibility();
  };

  const commitSelection = (value) => {
    setExpanded(false);
    input.value = getCharDisplayValue(game, value);
    updateClearVisibility();
    if (typeof onSelect === 'function') {
      onSelect(value);
    }
  };

  const onFocus = () => {
    // Open full candidate list immediately even when empty or showing current selection
    openList('');
  };

  const onCompositionStart = () => {
    isComposing = true;
  };

  const onCompositionEnd = () => {
    isComposing = false;
    updateClearVisibility();
    renderDropdown(input.value);
    activeIndex = currentItems.length > 0 ? 0 : -1;
    syncHighlight();
    setExpanded(true);
  };

  const onInput = (e) => {
    if (isComposing || e?.isComposing) return;
    updateClearVisibility();
    renderDropdown(input.value);
    activeIndex = currentItems.length > 0 ? 0 : -1;
    syncHighlight();
    setExpanded(true);
  };

  const onKeyDown = (e) => {
    const isNav = e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === 'Escape';
    if (!isNav) return;
    if (isImeKeyEvent(e, isComposing)) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        openList('');
      }
      if (currentItems.length > 0) {
        activeIndex = (activeIndex + 1) % currentItems.length;
        syncHighlight();
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) {
        openList('');
      }
      if (currentItems.length > 0) {
        activeIndex = activeIndex <= 0 ? currentItems.length - 1 : activeIndex - 1;
        syncHighlight();
      }
      return;
    }

    if (e.key === 'Enter') {
      if (isOpen && currentItems.length > 0) {
        e.preventDefault();
        const target = currentItems[activeIndex >= 0 ? activeIndex : 0];
        if (target) commitSelection(target.value);
      }
      return;
    }

    if (e.key === 'Escape') {
      if (isOpen) {
        e.preventDefault();
        setExpanded(false);
        restoreDisplay();
      }
    }
  };

  // Use pointerdown preventDefault so input does not blur before option registers on iPad/desktop
  let handledByPointerDown = false;
  const onDropdownPointerDown = (e) => {
    const opt = e.target.closest('[data-char-opt-value]');
    if (!opt) return;
    e.preventDefault();
    handledByPointerDown = true;
    commitSelection(opt.dataset.charOptValue);
  };

  const onDropdownClick = (e) => {
    if (handledByPointerDown) {
      handledByPointerDown = false;
      return;
    }
    const opt = e.target.closest('[data-char-opt-value]');
    if (!opt) return;
    commitSelection(opt.dataset.charOptValue);
  };

  const onClearClick = (e) => {
    e.preventDefault();
    input.value = '';
    updateClearVisibility();
    if (allowAll) {
      setExpanded(false);
      if (typeof onSelect === 'function') onSelect('ALL');
      input.focus();
    } else {
      openList('');
      input.focus();
    }
  };

  const onDocClick = (e) => {
    if (!wrap.contains(e.target) && isOpen) {
      setExpanded(false);
      restoreDisplay();
    }
  };

  input.addEventListener('focus', onFocus);
  input.addEventListener('compositionstart', onCompositionStart);
  input.addEventListener('compositionend', onCompositionEnd);
  input.addEventListener('input', onInput);
  input.addEventListener('keydown', onKeyDown);
  dropdown.addEventListener('pointerdown', onDropdownPointerDown);
  dropdown.addEventListener('click', onDropdownClick);
  clearBtn?.addEventListener('click', onClearClick);
  document.addEventListener('click', onDocClick);

  return () => {
    input.removeEventListener('focus', onFocus);
    input.removeEventListener('compositionstart', onCompositionStart);
    input.removeEventListener('compositionend', onCompositionEnd);
    input.removeEventListener('input', onInput);
    input.removeEventListener('keydown', onKeyDown);
    dropdown.removeEventListener('pointerdown', onDropdownPointerDown);
    dropdown.removeEventListener('click', onDropdownClick);
    clearBtn?.removeEventListener('click', onClearClick);
    document.removeEventListener('click', onDocClick);
  };
}

// Shared IME-safe helpers for text inputs and keyboard guards.

/**
 * Returns true if a keyboard event is part of an active IME composition.
 * Checks both the standard `isComposing` flag and legacy `keyCode === 229`.
 */
export function isImeKeyEvent(e, localComposing = false) {
  return Boolean(localComposing || e?.isComposing || e?.keyCode === 229);
}

/**
 * Bind an input element so filtering/callbacks never run during IME composition.
 * Runs `onCommit(value)` immediately once after `compositionend`.
 * Never modifies `input.value`.
 */
export function bindImeSafeInput(inputEl, { onCommit, onKeyDown = null } = {}) {
  if (!inputEl) return () => {};

  let isComposing = false;

  const handleCompositionStart = () => {
    isComposing = true;
  };

  const handleCompositionEnd = () => {
    isComposing = false;
    if (typeof onCommit === 'function') {
      onCommit(inputEl.value);
    }
  };

  const handleInput = (e) => {
    if (isComposing || e?.isComposing) return;
    if (typeof onCommit === 'function') {
      onCommit(inputEl.value);
    }
  };

  const handleKeyDown = (e) => {
    const navKey = e.key === 'Enter' || e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'Escape';
    if (navKey && isImeKeyEvent(e, isComposing)) return;
    if (typeof onKeyDown === 'function') {
      onKeyDown(e, isComposing);
    }
  };

  inputEl.addEventListener('compositionstart', handleCompositionStart);
  inputEl.addEventListener('compositionend', handleCompositionEnd);
  inputEl.addEventListener('input', handleInput);
  inputEl.addEventListener('keydown', handleKeyDown);

  return () => {
    inputEl.removeEventListener('compositionstart', handleCompositionStart);
    inputEl.removeEventListener('compositionend', handleCompositionEnd);
    inputEl.removeEventListener('input', handleInput);
    inputEl.removeEventListener('keydown', handleKeyDown);
  };
}

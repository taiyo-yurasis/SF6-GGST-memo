import {
  esc,
  MASTERY_OPTIONS,
  renderMasteryBtn,
  renderPinBtn,
  icons,
} from '../utils/dom.js';
import { renderComboBadgesHtml } from '../utils/tokens.js';
import { getCharShortJp } from '../data/characters.js';
import { renderCharSearchHtml } from './charSearch.js';

export function filterCombos(combos, game, filters) {
  const gameCombos = combos.filter((c) => c.game === game);
  const filtered = gameCombos.filter((c) => {
    if (filters.char && filters.char !== 'ALL' && c.character !== filters.char) return false;
    if (filters.mastery && filters.mastery !== 'ALL' && c.mastery !== filters.mastery) return false;
    if (filters.verifyOnly && !c.needsVerify) return false;
    if (filters.query) {
      const q = filters.query.toLowerCase();
      const hay = `${c.title} ${c.raw} ${c.okiRaw || ''} ${c.notes || ''} ${(c.tags || []).join(' ')} ${c.character}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  return { gameCombos, filtered };
}

export function renderComboCountText(filteredCount, totalCount) {
  return `${filteredCount}件 / 全${totalCount}件`;
}

export function renderComboResultsHtml({ game, combos, filters }) {
  const { filtered } = filterCombos(combos, game, filters);
  if (filtered.length === 0) {
    return `<div class="empty-state">
      <p>該当するコンボメモがありません。</p>
      <button type="button" class="btn btn-primary btn-sm" data-action="open-combo-modal">${icons.plus()} コンボを追加</button>
    </div>`;
  }
  return `<div class="card-list">
    ${filtered.map((c) => `
      <article class="memo-card">
        <div class="memo-card-head">
          <div style="min-width:0">
            <h3 class="memo-card-title">${esc(c.title)}</h3>
            <div class="memo-meta" style="margin-top:6px">
              <span class="badge badge-char">${esc(getCharShortJp(game, c.character))}</span>
              ${c.startup ? `<span class="badge badge-tag text-mono">発生${esc(c.startup)}F</span>` : ''}
              ${renderMasteryBtn('combo', c.id, c.mastery)}
              ${c.needsVerify ? '<span class="badge badge-verify">要再検証</span>' : ''}
            </div>
          </div>
          <div class="memo-card-actions">
            ${renderPinBtn('combo', c.id, c.pinned)}
            <button type="button" class="icon-btn" style="width:34px;height:34px" data-action="edit-combo" data-id="${esc(c.id)}" aria-label="編集">${icons.edit()}</button>
          </div>
        </div>
        <div class="combo-display-box">
          ${renderComboBadgesHtml(c.tokens, c.raw)}
        </div>
        ${(c.okiTokens?.length || c.okiRaw) ? `
          <div class="oki-block">
            <span class="oki-label">起き攻め / セットプレイ</span>
            ${renderComboBadgesHtml(c.okiTokens, c.okiRaw)}
          </div>
        ` : ''}
        ${c.notes ? `<p class="memo-body">${esc(c.notes)}</p>` : ''}
        ${(c.tags?.length) ? `
          <div class="memo-meta">
            ${c.tags.map((t) => `<span class="badge badge-tag">#${esc(t)}</span>`).join('')}
          </div>
        ` : ''}
      </article>
    `).join('')}
  </div>`;
}

export function renderComboModule({ game, combos, roster, filters }) {
  const { gameCombos, filtered } = filterCombos(combos, game, filters);

  const charSearchHtml = renderCharSearchHtml({
    id: 'combo-filter-char',
    game,
    characters: roster,
    value: filters.char || 'ALL',
    allowAll: true,
    allLabel: 'すべてのキャラ',
    ariaLabel: 'キャラで絞り込み',
    placeholder: 'すべてのキャラ（日/英で検索）',
  });

  const masteryChips = [
    { key: 'ALL', label: 'すべて' },
    ...MASTERY_OPTIONS,
  ].map((m) => `<button type="button" class="chip ${filters.mastery === m.key ? 'active' : ''}" data-combo-mastery="${esc(m.key)}">${esc(m.label)}</button>`).join('');

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">コンボメモ</h1>
        <p class="page-subtitle">${esc(game)} 専用6×5キーボード入力・起き攻めセットプレイ対応（<span id="combo-count-summary">${esc(renderComboCountText(filtered.length, gameCombos.length))}</span>）</p>
      </div>
      <button type="button" class="btn btn-primary" data-action="open-combo-modal">${icons.plus()} 新規コンボ</button>
    </div>

    <div class="filter-bar">
      <div class="filter-row">
        ${charSearchHtml}
        <input class="input" id="combo-filter-query" type="search" autocomplete="off" aria-label="タイトル・技・タグ検索" placeholder="タイトル・技・タグ検索..." value="${esc(filters.query)}" />
      </div>
      <div class="chip-scroll">
        ${masteryChips}
        <button type="button" class="chip warn ${filters.verifyOnly ? 'active' : ''}" data-combo-verify="1">要再検証のみ</button>
      </div>
    </div>

    <div id="combo-results-region">
      ${renderComboResultsHtml({ game, combos, filters })}
    </div>
  `;
}

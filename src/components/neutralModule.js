import {
  esc,
  MASTERY_OPTIONS,
  renderMasteryBtn,
  renderPinBtn,
  icons,
} from '../utils/dom.js';
import { getCharShortJp } from '../data/characters.js';
import { renderCharSearchHtml } from './charSearch.js';

export const DISTANCE_OPTIONS = ['全般', '近距離', '中距離', '遠距離', '画面端'];

export function filterNeutrals(neutrals, game, filters) {
  const gameItems = neutrals.filter((n) => n.game === game);
  const filtered = gameItems.filter((n) => {
    if (filters.char && filters.char !== 'ALL' && n.character !== filters.char) return false;
    if (filters.distance && filters.distance !== 'ALL' && n.distance !== filters.distance) return false;
    if (filters.mastery && filters.mastery !== 'ALL' && n.mastery !== filters.mastery) return false;
    if (filters.verifyOnly && !n.needsVerify) return false;
    if (filters.query) {
      const q = filters.query.toLowerCase();
      const hay = `${n.title} ${n.body} ${(n.tags || []).join(' ')} ${n.distance} ${n.character}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  return { gameItems, filtered };
}

export function renderNeutralCountText(filteredCount, totalCount) {
  return `${filteredCount}件 / 全${totalCount}件`;
}

export function renderNeutralResultsHtml({ game, neutrals, filters }) {
  const { filtered } = filterNeutrals(neutrals, game, filters);
  if (filtered.length === 0) {
    return `<div class="empty-state">
      <p>立ち回りメモがありません。</p>
      <button type="button" class="btn btn-primary btn-sm" data-action="open-neutral-modal">${icons.plus()} メモを追加</button>
    </div>`;
  }
  return `<div class="card-list">
    ${filtered.map((n) => `
      <article class="memo-card">
        <div class="memo-card-head">
          <div style="min-width:0">
            <h3 class="memo-card-title">${esc(n.title)}</h3>
            <div class="memo-meta" style="margin-top:6px">
              <span class="badge badge-char">${esc(getCharShortJp(game, n.character))}</span>
              <span class="badge badge-tag">${esc(n.distance)}</span>
              ${renderMasteryBtn('neutral', n.id, n.mastery)}
              ${n.needsVerify ? '<span class="badge badge-verify">要再検証</span>' : ''}
            </div>
          </div>
          <div class="memo-card-actions">
            ${renderPinBtn('neutral', n.id, n.pinned)}
            <button type="button" class="icon-btn" style="width:34px;height:34px" data-action="edit-neutral" data-id="${esc(n.id)}" aria-label="編集">${icons.edit()}</button>
          </div>
        </div>
        <p class="memo-body">${esc(n.body)}</p>
        ${n.tags?.length ? `<div class="memo-meta">${n.tags.map((t) => `<span class="badge badge-tag">#${esc(t)}</span>`).join('')}</div>` : ''}
      </article>
    `).join('')}
  </div>`;
}

export function renderNeutralModule({ game, neutrals, roster, filters }) {
  const { gameItems, filtered } = filterNeutrals(neutrals, game, filters);

  const charSearchHtml = renderCharSearchHtml({
    id: 'neutral-filter-char',
    game,
    characters: roster,
    value: filters.char || 'ALL',
    allowAll: true,
    allLabel: 'すべてのキャラ',
    ariaLabel: 'キャラで絞り込み',
    placeholder: 'すべてのキャラ（日/英で検索）',
  });

  const distChips = ['ALL', ...DISTANCE_OPTIONS].map((d) =>
    `<button type="button" class="chip ${filters.distance === d ? 'active' : ''}" data-neutral-dist="${esc(d)}">${d === 'ALL' ? '全距離' : esc(d)}</button>`
  ).join('');

  const masteryChips = [{ key: 'ALL', label: 'すべて' }, ...MASTERY_OPTIONS].map((m) =>
    `<button type="button" class="chip ${filters.mastery === m.key ? 'active' : ''}" data-neutral-mastery="${esc(m.key)}">${esc(m.label)}</button>`
  ).join('');

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">立ち回りメモ</h1>
        <p class="page-subtitle">通常テキスト入力・距離別 / キャラ別に管理（<span id="neutral-count-summary">${esc(renderNeutralCountText(filtered.length, gameItems.length))}</span>）</p>
      </div>
      <button type="button" class="btn btn-primary" data-action="open-neutral-modal">${icons.plus()} 新規メモ</button>
    </div>

    <div class="filter-bar">
      <div class="filter-row">
        ${charSearchHtml}
        <input class="input" id="neutral-filter-query" type="search" autocomplete="off" aria-label="キーワード・タグ検索" placeholder="キーワード・タグ検索..." value="${esc(filters.query)}" />
      </div>
      <div class="chip-scroll">${distChips}</div>
      <div class="chip-scroll">
        ${masteryChips}
        <button type="button" class="chip warn ${filters.verifyOnly ? 'active' : ''}" data-neutral-verify="1">要再検証のみ</button>
      </div>
    </div>

    <div id="neutral-results-region">
      ${renderNeutralResultsHtml({ game, neutrals, filters })}
    </div>
  `;
}

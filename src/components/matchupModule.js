import {
  esc,
  MASTERY_OPTIONS,
  renderMasteryBtn,
  renderPinBtn,
  icons,
} from '../utils/dom.js';
import { getCharShortJp, matchCharacterQuery } from '../data/characters.js';
import { renderCharSearchHtml } from './charSearch.js';

export function filterMatchups(matchups, game, filters) {
  const gameItems = matchups.filter((m) => m.game === game);
  const filtered = gameItems.filter((m) => {
    if (filters.opponent && filters.opponent !== 'ALL' && m.opponent !== filters.opponent) return false;
    if (filters.mastery && filters.mastery !== 'ALL' && m.mastery !== filters.mastery) return false;
    if (filters.verifyOnly && !m.needsVerify) return false;
    if (filters.query) {
      const q = filters.query.toLowerCase();
      const charHit = matchCharacterQuery(game, m.opponent, q) || matchCharacterQuery(game, m.character, q);
      const textHit = `${m.punishMemo} ${m.gimmickMemo} ${m.keyPoints} ${(m.tags || []).join(' ')}`.toLowerCase().includes(q);
      if (!charHit && !textHit) return false;
    }
    return true;
  });
  return { gameItems, filtered };
}

export function renderMatchupCountText(filteredCount) {
  return `${filteredCount}件`;
}

export function renderMatchupResultsHtml({ game, matchups, filters }) {
  const { filtered } = filterMatchups(matchups, game, filters);
  if (filtered.length === 0) {
    return `<div class="empty-state">
      <p>キャラ対策メモがありません。</p>
      <button type="button" class="btn btn-primary btn-sm" data-action="open-matchup-modal">${icons.plus()} 対策を追加</button>
    </div>`;
  }
  return `<div class="card-list">
    ${filtered.map((m) => `
      <article class="memo-card">
        <div class="memo-card-head">
          <div style="min-width:0">
            <h3 class="memo-card-title">${esc(getCharShortJp(game, m.character))} vs ${esc(getCharShortJp(game, m.opponent))}</h3>
            <div class="memo-meta" style="margin-top:6px">
              <span class="badge badge-tag">${esc(m.opponent)}</span>
              ${renderMasteryBtn('matchup', m.id, m.mastery)}
              ${m.needsVerify ? '<span class="badge badge-verify">要再検証</span>' : ''}
            </div>
          </div>
          <div class="memo-card-actions">
            ${renderPinBtn('matchup', m.id, m.pinned)}
            <button type="button" class="icon-btn" style="width:34px;height:34px" data-action="open-cheatsheet" data-opp="${esc(m.opponent)}" title="カンペ表示" aria-label="カンペ表示">${icons.cheat()}</button>
            <button type="button" class="icon-btn" style="width:34px;height:34px" data-action="edit-matchup" data-id="${esc(m.id)}" aria-label="編集">${icons.edit()}</button>
          </div>
        </div>
        ${m.keyPoints ? `<div class="oki-block"><span class="oki-label">要点メモ</span><p class="memo-body">${esc(m.keyPoints)}</p></div>` : ''}
        ${m.punishMemo ? `<div class="oki-block"><span class="oki-label" style="color:var(--frame-punish-fg)">確定反撃</span><p class="memo-body">${esc(m.punishMemo)}</p></div>` : ''}
        ${m.gimmickMemo ? `<div class="oki-block"><span class="oki-label" style="color:var(--status-stable-fg)">ぼったくり対策</span><p class="memo-body">${esc(m.gimmickMemo)}</p></div>` : ''}
        ${m.tags?.length ? `<div class="memo-meta">${m.tags.map((t) => `<span class="badge badge-tag">#${esc(t)}</span>`).join('')}</div>` : ''}
      </article>
    `).join('')}
  </div>`;
}

export function renderMatchupModule({ game, matchups, roster, filters }) {
  const { filtered } = filterMatchups(matchups, game, filters);

  const oppSearchHtml = renderCharSearchHtml({
    id: 'matchup-filter-opp',
    game,
    characters: roster,
    value: filters.opponent || 'ALL',
    allowAll: true,
    allLabel: 'すべての相手キャラ',
    ariaLabel: '相手キャラで絞り込み',
    placeholder: 'すべての相手キャラ（日/英で検索）',
  });

  const masteryChips = [{ key: 'ALL', label: 'すべて' }, ...MASTERY_OPTIONS].map((m) =>
    `<button type="button" class="chip ${filters.mastery === m.key ? 'active' : ''}" data-matchup-mastery="${esc(m.key)}">${esc(m.label)}</button>`
  ).join('');

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">キャラ対策メモ</h1>
        <p class="page-subtitle">確定反撃・ぼったくり対策・要点を相手キャラ別に管理（<span id="matchup-count-summary">${esc(renderMatchupCountText(filtered.length))}</span>）</p>
      </div>
      <button type="button" class="btn btn-primary" data-action="open-matchup-modal">${icons.plus()} 新規対策</button>
    </div>

    <div class="filter-bar">
      <div class="filter-row">
        ${oppSearchHtml}
        <input class="input" id="matchup-filter-query" type="search" autocomplete="off" aria-label="相手キャラ名・内容検索" placeholder="相手キャラ名（日/英）・内容検索..." value="${esc(filters.query)}" />
      </div>
      <div class="chip-scroll">
        ${masteryChips}
        <button type="button" class="chip warn ${filters.verifyOnly ? 'active' : ''}" data-matchup-verify="1">要再検証のみ</button>
      </div>
    </div>

    <div id="matchup-results-region">
      ${renderMatchupResultsHtml({ game, matchups, filters })}
    </div>
  `;
}

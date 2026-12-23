import { esc, renderMasteryBtn, renderPinBtn, icons } from '../utils/dom.js';
import { renderComboBadgesHtml } from '../utils/tokens.js';
import { getCharShortJp } from '../data/characters.js';

export function renderTodayModule({ game, combos, neutrals, matchups, datasetVersion }) {
  const pCombos = combos.filter((c) => c.game === game && c.pinned);
  const pNeutrals = neutrals.filter((n) => n.game === game && n.pinned);
  const pMatchups = matchups.filter((m) => m.game === game && m.pinned);
  const totalPinned = pCombos.length + pNeutrals.length + pMatchups.length;

  const allGame = [
    ...combos.filter((c) => c.game === game),
    ...neutrals.filter((n) => n.game === game),
    ...matchups.filter((m) => m.game === game),
  ];
  const verifyCount = allGame.filter((x) => x.needsVerify).length;
  const matchReadyCount = allGame.filter((x) => x.mastery === 'match').length;

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">今日やるリスト</h1>
        <p class="page-subtitle">
          ${esc(game)} ピン留め項目を横断一覧
          ${datasetVersion ? `・<span class="text-mono">v${esc(datasetVersion)}</span>` : ''}
        </p>
      </div>
      <button type="button" class="btn btn-secondary btn-sm" data-action="go-tab" data-tab="cheat">${icons.cheat()} カンペ表示</button>
    </div>

    <div class="today-stats">
      <div class="stat-tile">
        <div class="stat-val" style="color:var(--accent)">${totalPinned}</div>
        <div class="stat-lbl">ピン留め</div>
      </div>
      <div class="stat-tile">
        <div class="stat-val" style="color:var(--status-match-fg)">${matchReadyCount}</div>
        <div class="stat-lbl">実戦投入</div>
      </div>
      <div class="stat-tile">
        <div class="stat-val" style="color:var(--verify-fg)">${verifyCount}</div>
        <div class="stat-lbl">要再検証</div>
      </div>
    </div>

    ${totalPinned === 0 ? `
      <div class="empty-state">
        <p>今日やるリストは空です。</p>
        <p>コンボ・立ち回り・キャラ対策カードのピン留めアイコンを押すとここに追加されます。</p>
      </div>
    ` : ''}

    ${pCombos.length > 0 ? `
      <div class="section-label">${icons.combo()} コンボ (${pCombos.length})</div>
      <div class="card-list">
        ${pCombos.map((c) => `
          <article class="memo-card">
            <div class="memo-card-head">
              <div>
                <h3 class="memo-card-title">${esc(c.title)}</h3>
                <div class="memo-meta" style="margin-top:5px">
                  <span class="badge badge-char">${esc(getCharShortJp(game, c.character))}</span>
                  ${c.startup ? `<span class="badge badge-tag text-mono">発生${esc(c.startup)}F</span>` : ''}
                  ${renderMasteryBtn('combo', c.id, c.mastery)}
                  ${c.needsVerify ? '<span class="badge badge-verify">要再検証</span>' : ''}
                </div>
              </div>
              <div class="memo-card-actions">
                ${renderPinBtn('combo', c.id, true)}
                <button type="button" class="icon-btn" style="width:34px;height:34px" data-action="edit-combo" data-id="${esc(c.id)}">${icons.edit()}</button>
              </div>
            </div>
            <div class="combo-display-box">${renderComboBadgesHtml(c.tokens, c.raw)}</div>
            ${(c.okiTokens?.length || c.okiRaw) ? `
              <div class="oki-block">
                <span class="oki-label">起き攻め / セットプレイ</span>
                ${renderComboBadgesHtml(c.okiTokens, c.okiRaw)}
              </div>
            ` : ''}
          </article>
        `).join('')}
      </div>
    ` : ''}

    ${pNeutrals.length > 0 ? `
      <div class="section-label">${icons.neutral()} 立ち回り (${pNeutrals.length})</div>
      <div class="card-list">
        ${pNeutrals.map((n) => `
          <article class="memo-card">
            <div class="memo-card-head">
              <div>
                <h3 class="memo-card-title">${esc(n.title)}</h3>
                <div class="memo-meta" style="margin-top:5px">
                  <span class="badge badge-char">${esc(getCharShortJp(game, n.character))}</span>
                  <span class="badge badge-tag">${esc(n.distance)}</span>
                  ${renderMasteryBtn('neutral', n.id, n.mastery)}
                  ${n.needsVerify ? '<span class="badge badge-verify">要再検証</span>' : ''}
                </div>
              </div>
              <div class="memo-card-actions">
                ${renderPinBtn('neutral', n.id, true)}
                <button type="button" class="icon-btn" style="width:34px;height:34px" data-action="edit-neutral" data-id="${esc(n.id)}">${icons.edit()}</button>
              </div>
            </div>
            <p class="memo-body">${esc(n.body)}</p>
          </article>
        `).join('')}
      </div>
    ` : ''}

    ${pMatchups.length > 0 ? `
      <div class="section-label">${icons.matchup()} キャラ対策 (${pMatchups.length})</div>
      <div class="card-list">
        ${pMatchups.map((m) => `
          <article class="memo-card">
            <div class="memo-card-head">
              <div>
                <h3 class="memo-card-title">${esc(getCharShortJp(game, m.character))} vs ${esc(getCharShortJp(game, m.opponent))}</h3>
                <div class="memo-meta" style="margin-top:5px">
                  ${renderMasteryBtn('matchup', m.id, m.mastery)}
                  ${m.needsVerify ? '<span class="badge badge-verify">要再検証</span>' : ''}
                </div>
              </div>
              <div class="memo-card-actions">
                ${renderPinBtn('matchup', m.id, true)}
                <button type="button" class="icon-btn" style="width:34px;height:34px" data-action="open-cheatsheet" data-opp="${esc(m.opponent)}">${icons.cheat()}</button>
                <button type="button" class="icon-btn" style="width:34px;height:34px" data-action="edit-matchup" data-id="${esc(m.id)}">${icons.edit()}</button>
              </div>
            </div>
            ${m.keyPoints ? `<p class="memo-body">${esc(m.keyPoints)}</p>` : ''}
          </article>
        `).join('')}
      </div>
    ` : ''}
  `;
}

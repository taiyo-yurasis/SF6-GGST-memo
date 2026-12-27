import { esc, icons } from '../utils/dom.js';
import { renderComboBadgesHtml } from '../utils/tokens.js';
import { getCharShortJp } from '../data/characters.js';
import { isPunishable } from '../services/frameData.js';
import { renderCharSearchHtml } from './charSearch.js';

export function renderCheatSheetModule({
  game,
  roster,
  myChar,
  oppChar,
  combos,
  matchups,
  dataset,
}) {
  const matchup = matchups.find((m) => m.game === game && m.opponent === oppChar && m.character === myChar)
    || matchups.find((m) => m.game === game && m.opponent === oppChar)
    || null;

  const myCombos = combos.filter((c) => c.game === game && c.character === myChar);
  const keyOkiCombos = myCombos.filter((c) => (c.okiTokens?.length || c.okiRaw) || c.pinned);
  const punishCombos = myCombos.filter((c) => (c.tags || []).some((t) => /確反|パニカン|4F|確定/.test(t)) || c.startup);

  // Pull top punishable moves from frame data if available
  const oppEntry = dataset?.characters?.find((c) => c.character === oppChar) || null;
  const topPunishes = oppEntry
    ? (oppEntry.moves || [])
        .filter((m) => isPunishable(game, m.onBlock) && m.category !== 'sa')
        .sort((a, b) => a.onBlock - b.onBlock)
        .slice(0, 6)
    : [];

  const myCharSearchHtml = renderCharSearchHtml({
    id: 'cheat-my-char',
    game,
    characters: roster,
    value: myChar,
    allowAll: false,
    ariaLabel: '自キャラを選択',
    placeholder: '自キャラ検索（日/英）',
    wrapClass: 'cheat-char-search',
  });

  const oppCharSearchHtml = renderCharSearchHtml({
    id: 'cheat-opp-char',
    game,
    characters: roster,
    value: oppChar,
    allowAll: false,
    ariaLabel: '相手キャラを選択',
    placeholder: '相手キャラ検索（日/英）',
    wrapClass: 'cheat-char-search',
  });

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">対戦ロード中カンペ</h1>
        <p class="page-subtitle">自キャラ × 相手キャラの要点・主要確反・重要セットプレイを大きく1画面表示</p>
      </div>
      <button type="button" class="btn btn-secondary btn-sm" data-action="go-tab" data-tab="frames">${icons.frames()} フレーム表へ</button>
    </div>

    <div class="cheat-selector">
      <div class="field-group">
        <label class="field-label" for="cheat-my-char">自キャラ</label>
        ${myCharSearchHtml}
      </div>
      <div class="cheat-vs">VS</div>
      <div class="field-group">
        <label class="field-label" for="cheat-opp-char">相手キャラ</label>
        ${oppCharSearchHtml}
      </div>
    </div>

    <div class="cheat-grid">
      <section class="cheat-card">
        <h2 class="cheat-card-title">${icons.matchup()} 対策メモ要点（${esc(getCharShortJp(game, oppChar))}）</h2>
        ${matchup ? `
          ${matchup.keyPoints ? `<p class="cheat-big-text">${esc(matchup.keyPoints)}</p>` : ''}
          ${matchup.gimmickMemo ? `
            <div class="cheat-item">
              <span class="oki-label" style="color:var(--status-stable-fg)">ぼったくり対策</span>
              <p class="memo-body" style="font-size:15px;color:var(--text-primary)">${esc(matchup.gimmickMemo)}</p>
            </div>
          ` : ''}
          ${matchup.punishMemo ? `
            <div class="cheat-item">
              <span class="oki-label" style="color:var(--frame-punish-fg)">確定反撃メモ</span>
              <p class="memo-body" style="font-size:15px;color:var(--text-primary)">${esc(matchup.punishMemo)}</p>
            </div>
          ` : ''}
          <div>
            <button type="button" class="btn btn-secondary btn-sm" data-action="edit-matchup" data-id="${esc(matchup.id)}">${icons.edit()} 対策を編集</button>
          </div>
        ` : `
          <p class="text-muted">この組み合わせの対策メモはまだありません。</p>
          <div>
            <button type="button" class="btn btn-primary btn-sm" data-action="open-matchup-modal" data-opp="${esc(oppChar)}">${icons.plus()} 対策メモを作成</button>
          </div>
        `}
      </section>

      <section class="cheat-card">
        <h2 class="cheat-card-title" style="color:var(--frame-punish-fg)">⚡ 主要確反（${esc(getCharShortJp(game, oppChar))} → ガード硬直）</h2>
        ${topPunishes.length > 0 ? topPunishes.map((m) => `
          <div class="cheat-item" style="flex-direction:row;align-items:center;justify-content:space-between">
            <div style="min-width:0">
              <div style="font-size:15px;font-weight:700">${esc(m.name)}</div>
              <div class="text-mono" style="font-size:12px;color:var(--accent-2)">${m.command === '' ? '—（自動派生）' : esc(m.command)}</div>
            </div>
            <span class="frame-block-badge is-punish" style="font-size:15px">${esc(m.onBlock)}</span>
          </div>
        `).join('') : `<p class="text-muted">フレームデータ上の確反対象技がまだありません。</p>`}
      </section>

      <section class="cheat-card">
        <h2 class="cheat-card-title">${icons.combo()} 自分の確反コンボ（${esc(getCharShortJp(game, myChar))}）</h2>
        ${punishCombos.length > 0 ? punishCombos.map((c) => `
          <div class="cheat-item">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
              <strong style="font-size:15px">${esc(c.title)}</strong>
              ${c.startup ? `<span class="badge badge-tag text-mono">発生${esc(c.startup)}F</span>` : ''}
            </div>
            ${renderComboBadgesHtml(c.tokens, c.raw)}
          </div>
        `).join('') : `<p class="text-muted">確反用コンボを登録するとここに大きく表示されます。</p>`}
      </section>

      <section class="cheat-card">
        <h2 class="cheat-card-title" style="color:var(--accent-2)">重要セットプレイ・起き攻め</h2>
        ${keyOkiCombos.length > 0 ? keyOkiCombos.map((c) => `
          <div class="cheat-item">
            <strong style="font-size:15px">${esc(c.title)}</strong>
            ${(c.okiTokens?.length || c.okiRaw)
              ? renderComboBadgesHtml(c.okiTokens, c.okiRaw)
              : renderComboBadgesHtml(c.tokens, c.raw)}
          </div>
        `).join('') : `<p class="text-muted">起き攻め枠・ピン留めを設定したコンボがここに表示されます。</p>`}
      </section>
    </div>
  `;
}

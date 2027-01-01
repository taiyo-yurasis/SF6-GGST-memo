import { esc, icons } from '../utils/dom.js';
import { renderComboBadgesHtml } from '../utils/tokens.js';
import {
  FRAME_CATEGORIES,
  filterMoves,
  findFramePunishStarters,
  isPunishable,
  isSafeOnBlock,
  punishThreshold,
} from '../services/frameData.js';
import { formatCharLabel, getCharShortJp } from '../data/characters.js';
import { renderCharSearchHtml } from './charSearch.js';

function formatSigned(v) {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'number') {
    if (v > 0) return `+${v}`;
    return String(v);
  }
  return String(v);
}

function getBlockClass(game, v) {
  if (typeof v !== 'number') return 'is-null';
  if (v >= 1) return 'is-plus';
  if (v === 0) return 'is-even';
  if (isPunishable(game, v)) return 'is-punish';
  return 'is-safe';
}

function getBlockTextClass(game, v) {
  if (typeof v !== 'number') return 'f-null';
  if (v >= 1) return 'f-plus';
  if (v === 0) return 'f-even';
  if (isPunishable(game, v)) return 'f-punish';
  return 'f-safe';
}

export function renderFrameTableResultsHtml({
  game,
  dataset,
  myChar,
  combos,
  filters,
  expandedMoveKey,
}) {
  const chars = dataset.characters;
  const activeCharName = chars.some((c) => c.character === filters.char)
    ? filters.char
    : chars[0].character;
  const activeEntry = chars.find((c) => c.character === activeCharName) || chars[0];
  const playerEntry = chars.find((c) => c.character === myChar) || null;

  const allMoves = activeEntry.moves || [];
  const filteredMoves = filterMoves(allMoves, {
    game,
    category: filters.category,
    quick: filters.quick,
    query: filters.query,
  });

  const punishCount = allMoves.filter((m) => isPunishable(game, m.onBlock)).length;
  const safeCount = allMoves.filter((m) => isSafeOnBlock(game, m.onBlock)).length;
  const plusCount = allMoves.filter((m) => typeof m.onBlock === 'number' && m.onBlock >= 1).length;
  const verifyCount = allMoves.filter((m) => m.needsVerify).length;

  const myCombos = combos.filter((c) => c.game === game && c.character === myChar && typeof c.startup === 'number' && c.startup > 0);

  const rowsHtml = filteredMoves.length === 0
    ? `<div class="empty-state"><p>条件に一致する技がありません。</p></div>`
    : filteredMoves.map((m, idx) => {
        const moveKey = `${activeEntry.character}::${m.name}::${m.command}::${idx}`;
        const isExpanded = expandedMoveKey === moveKey;
        const cmdDisplay = m.command === ''
          ? `<span>—</span><span class="badge badge-auto">自動派生</span>`
          : `<span>${esc(m.command)}</span>`;
        const bCls = getBlockClass(game, m.onBlock);
        const bTxtCls = getBlockTextClass(game, m.onBlock);
        const hTxtCls = m.onHit === null ? 'f-null' : (m.onHit >= 0 ? 'f-plus' : 'f-punish');

        let detailHtml = '';
        if (isExpanded) {
          const punishable = isPunishable(game, m.onBlock);
          const gap = punishable ? Math.abs(m.onBlock) : 0;
          const linkedCombos = punishable
            ? myCombos.filter((c) => c.startup <= gap).sort((a, b) => b.startup - a.startup)
            : [];
          const starterSuggestions = punishable && playerEntry
            ? findFramePunishStarters(playerEntry.moves || [], m.onBlock)
            : [];

          detailHtml = `
            <div class="frame-detail">
              <div class="frame-nums" style="grid-template-columns:repeat(4, minmax(0,1fr))">
                <div class="frame-cell"><span class="frame-cell-k">ガード属性</span><span class="frame-cell-v">${esc(m.guard || '—')}</span></div>
                <div class="frame-cell"><span class="frame-cell-k">カテゴリ</span><span class="frame-cell-v">${esc(m.category)}</span></div>
                <div class="frame-cell"><span class="frame-cell-k">発生</span><span class="frame-cell-v">${esc(m.startup ?? '—')}</span></div>
                <div class="frame-cell"><span class="frame-cell-k">硬直</span><span class="frame-cell-v">${esc(m.recovery ?? '—')}</span></div>
              </div>
              ${m.notes ? `<div class="frame-notes-box"><strong>備考:</strong> ${esc(m.notes)}</div>` : `<div class="text-muted" style="font-size:12px">備考なし</div>`}
              ${punishable ? `
                <div class="punish-link-box">
                  <div class="punish-link-title">
                    <span>⚡ ${esc(getCharShortJp(game, myChar))} の確反候補（-${gap}F → 発生 ${gap}F以下）</span>
                    <button type="button" class="btn btn-secondary btn-sm" data-action="quick-add-punish" data-opp="${esc(activeEntry.character)}" data-move="${esc(m.name)}" data-gap="${gap}">メモに追記</button>
                  </div>
                  ${linkedCombos.length > 0
                    ? linkedCombos.map((c) => `
                        <div class="punish-candidate">
                          <div style="min-width:0;flex:1">
                            <div style="font-size:13px;font-weight:700;display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                              <span>${esc(c.title)}</span>
                              <span class="badge badge-tag text-mono">発生${esc(c.startup)}F</span>
                            </div>
                            <div style="margin-top:4px">${renderComboBadgesHtml(c.tokens, c.raw)}</div>
                          </div>
                          <button type="button" class="btn btn-secondary btn-sm" data-action="edit-combo" data-id="${esc(c.id)}">開く</button>
                        </div>
                      `).join('')
                    : `<div style="font-size:12px;color:var(--text-secondary)">登録済みコンボに発生 ${gap}F以下のものがまだありません。コンボ編集画面で「発生F」を設定すると自動リンクされます。</div>`
                  }
                  ${starterSuggestions.length > 0 ? `
                    <div style="font-size:11px;color:var(--text-secondary)">
                      <strong>フレーム上の始動技候補（${esc(getCharShortJp(game, myChar))}）:</strong>
                      <div class="chip-scroll" style="margin-top:4px">
                        ${starterSuggestions.map((s) => `<span class="badge badge-tag text-mono">${esc(s.command || s.name)} (${esc(s.startup)}F)</span>`).join('')}
                      </div>
                    </div>
                  ` : ''}
                </div>
              ` : ''}
            </div>
          `;
        }

        return `
          <div class="frame-row ${isExpanded ? 'expanded' : ''}" data-frame-expand="${esc(moveKey)}">
            <div class="frame-row-desktop">
              <div class="frame-row-top">
                <div class="frame-move-info">
                  <div class="frame-move-name">
                    <span>${esc(m.name)}</span>
                    ${m.needsVerify ? '<span class="badge badge-verify">要再検証</span>' : ''}
                  </div>
                  <div class="frame-move-cmd">
                    ${cmdDisplay}
                    <span class="frame-cat-pill">${esc(m.category)}</span>
                  </div>
                </div>
                <span class="frame-block-badge frame-row-mobile-only ${bCls}">${esc(formatSigned(m.onBlock))}</span>
              </div>

              <!-- Desktop inline numeric columns -->
              <div class="frame-row-desktop-cells text-mono" style="text-align:center;font-weight:700">${esc(m.startup ?? '—')}</div>
              <div class="frame-row-desktop-cells text-mono" style="text-align:center">${esc(m.active ?? '—')}</div>
              <div class="frame-row-desktop-cells text-mono" style="text-align:center">${esc(m.recovery ?? '—')}</div>
              <div class="frame-row-desktop-cells text-mono ${hTxtCls}" style="text-align:center;font-weight:700">${esc(formatSigned(m.onHit))}</div>
              <div class="frame-row-desktop-cells" style="text-align:center"><span class="frame-block-badge ${bCls}">${esc(formatSigned(m.onBlock))}</span></div>
              <div class="frame-row-desktop-cells" style="text-align:center;font-size:12px;color:var(--text-secondary)">${esc(m.guard || '—')}</div>
            </div>

            <!-- Mobile numeric grid -->
            <div class="frame-nums frame-row-mobile-only">
              <div class="frame-cell"><span class="frame-cell-k">発生</span><span class="frame-cell-v">${esc(m.startup ?? '—')}</span></div>
              <div class="frame-cell"><span class="frame-cell-k">持続</span><span class="frame-cell-v">${esc(m.active ?? '—')}</span></div>
              <div class="frame-cell"><span class="frame-cell-k">硬直</span><span class="frame-cell-v">${esc(m.recovery ?? '—')}</span></div>
              <div class="frame-cell"><span class="frame-cell-k">H</span><span class="frame-cell-v ${hTxtCls}">${esc(formatSigned(m.onHit))}</span></div>
              <div class="frame-cell"><span class="frame-cell-k">G</span><span class="frame-cell-v ${bTxtCls}">${esc(formatSigned(m.onBlock))}</span></div>
            </div>

            ${detailHtml}
          </div>
        `;
      }).join('');

  return `
    <div class="frame-summary-strip">
      <div class="stat-tile">
        <div class="stat-val" style="color:var(--frame-punish-fg)">${punishCount}</div>
        <div class="stat-lbl">確反あり (≤ ${punishThreshold(game)})</div>
      </div>
      <div class="stat-tile">
        <div class="stat-val" style="color:var(--frame-safe-fg)">${safeCount}</div>
        <div class="stat-lbl">確反なし (${punishThreshold(game) + 1}〜0)</div>
      </div>
      <div class="stat-tile">
        <div class="stat-val" style="color:var(--frame-plus-fg)">${plusCount}</div>
        <div class="stat-lbl">ガード有利 (≥ +1)</div>
      </div>
      <div class="stat-tile">
        <div class="stat-val" style="color:var(--verify-fg)">${verifyCount}</div>
        <div class="stat-lbl">要再検証</div>
      </div>
    </div>

    <div class="frame-header-row">
      <span>技名 / コマンド</span>
      <span>発生</span>
      <span>持続</span>
      <span>硬直</span>
      <span>H</span>
      <span>G</span>
      <span>属性</span>
    </div>

    <div class="frame-list">
      ${rowsHtml}
    </div>
  `;
}

export function renderFrameTableModule({
  game,
  dataset,
  myChar,
  combos,
  filters,
  expandedMoveKey,
}) {
  if (!dataset || !Array.isArray(dataset.characters) || dataset.characters.length === 0) {
    return `
      <div class="page-header">
        <div>
          <h1 class="page-title">フレーム表</h1>
          <p class="page-subtitle">${esc(game)} のフレームデータが未読み込みです</p>
        </div>
      </div>
      <div class="empty-state">
        <p style="font-size:15px;font-weight:700;color:var(--text-primary)">${esc(game)} のフレームデータJSONを読み込んでください</p>
        <p>SF6と同じ共通スキーマの <strong>GGST（Ver.2.04）</strong> JSONをインポートすると、即座にフレーム表・確反自動リンク・カンペビューが連動します。</p>
        <button type="button" class="btn btn-primary" data-action="trigger-frame-import">${icons.plus()} フレームデータJSONを読み込む</button>
      </div>
    `;
  }

  const chars = dataset.characters;
  const activeCharName = chars.some((c) => c.character === filters.char)
    ? filters.char
    : chars[0].character;
  const activeEntry = chars.find((c) => c.character === activeCharName) || chars[0];
  const allMoves = activeEntry.moves || [];

  const punishCount = allMoves.filter((m) => isPunishable(game, m.onBlock)).length;
  const safeCount = allMoves.filter((m) => isSafeOnBlock(game, m.onBlock)).length;
  const plusCount = allMoves.filter((m) => typeof m.onBlock === 'number' && m.onBlock >= 1).length;
  const verifyCount = allMoves.filter((m) => m.needsVerify).length;

  const quickChips = [
    { key: 'all', label: `すべて (${allMoves.length})`, cls: '' },
    { key: 'punish', label: `確反あり (${punishCount})`, cls: 'danger' },
    { key: 'safe', label: `確反なし (${safeCount})`, cls: 'safe' },
    { key: 'plus', label: `ガード有利 (${plusCount})`, cls: 'success' },
    { key: 'verify', label: `要再検証 (${verifyCount})`, cls: 'warn' },
  ].map((q) => `<button type="button" class="chip ${q.cls} ${filters.quick === q.key ? 'active' : ''}" data-frame-quick="${esc(q.key)}">${esc(q.label)}</button>`).join('');

  const catTabs = FRAME_CATEGORIES.map((cat) => {
    const count = cat.key === 'all' ? allMoves.length : allMoves.filter((m) => m.category === cat.key).length;
    return `<button type="button" class="chip ${filters.category === cat.key ? 'active' : ''}" data-frame-cat="${esc(cat.key)}">${esc(cat.label)} <span class="text-muted" style="font-size:10px">${count}</span></button>`;
  }).join('');

  const charSearchHtml = renderCharSearchHtml({
    id: 'frame-char-search',
    game,
    characters: chars.map((c) => c.character),
    value: activeEntry.character,
    allowAll: false,
    ariaLabel: 'キャラクター選択',
    placeholder: 'キャラ検索（例: Yasmine / ヤスミン / エド / Ingrid）',
  });

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">
          ${esc(formatCharLabel(game, activeEntry.character))} フレーム表
          <span class="badge badge-ver">v${esc(dataset.version)}</span>
        </h1>
        <p class="page-subtitle">全${chars.length}キャラ・${esc(dataset.totalMoves)}技 / タップで備考・確反コンボ候補を表示</p>
      </div>
      <button type="button" class="btn btn-secondary btn-sm" data-action="open-cheatsheet" data-opp="${esc(activeEntry.character)}">${icons.cheat()} カンペで見る</button>
    </div>

    <div class="filter-bar">
      <div class="filter-row">
        ${charSearchHtml}
        <input class="input" id="frame-move-query" type="search" autocomplete="off" aria-label="技名・コマンド・備考で検索" placeholder="技名・コマンド・備考で検索..." value="${esc(filters.query)}" />
      </div>

      <div class="chip-scroll">${quickChips}</div>
      <div class="chip-scroll">${catTabs}</div>
    </div>

    <div id="frame-results-region">
      ${renderFrameTableResultsHtml({ game, dataset, myChar, combos, filters, expandedMoveKey })}
    </div>
  `;
}

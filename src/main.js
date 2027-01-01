import './style.css';
import { createInitialState } from './data/seed.js';
import { getMergedRoster, formatCharLabel, getCharShortJp } from './data/characters.js';
import {
  loadLocalState,
  saveLocalState,
  backupLocalState,
  quarantineLocalState,
  idbDeleteFrameDataset,
  STATE_KEY,
} from './services/storage.js';
import {
  loadFrameDataset,
  prepareFrameDatasetImport,
  saveFrameDatasetRecord,
} from './services/frameData.js';
import { normalizeState } from './services/stateData.js';
import {
  isSupabaseConfigured,
  getSupabaseConfig,
  saveRuntimeConfig,
  clearRuntimeConfig,
  getCurrentSession,
  signInWithEmailPassword,
  signUpWithEmailPassword,
  signOutAccount,
  fetchRemoteState,
  pushRemoteState,
  loadSyncMeta,
  markLocalDirty,
  markSynced,
  clearSyncMeta,
  decideSyncAction,
} from './services/supabaseSync.js';
import {
  downloadJsonFile,
  createBackupPayload,
  parseBackupPayload,
  readFileAsJson,
} from './services/exporter.js';
import { createComboKeyboard } from './components/comboKeyboard.js';
import { attachCharSearch, closeAllCharSearches } from './components/charSearch.js';
import { renderTodayModule } from './components/todayModule.js';
import {
  renderComboModule,
  renderComboResultsHtml,
  filterCombos,
  renderComboCountText,
} from './components/comboModule.js';
import {
  renderNeutralModule,
  renderNeutralResultsHtml,
  filterNeutrals,
  renderNeutralCountText,
  DISTANCE_OPTIONS,
} from './components/neutralModule.js';
import {
  renderMatchupModule,
  renderMatchupResultsHtml,
  filterMatchups,
  renderMatchupCountText,
} from './components/matchupModule.js';
import {
  renderFrameTableModule,
  renderFrameTableResultsHtml,
} from './components/frameTableModule.js';
import { renderCheatSheetModule } from './components/cheatSheetModule.js';
import {
  esc,
  uid,
  MASTERY_OPTIONS,
  nextMastery,
  showToast,
  icons,
} from './utils/dom.js';

const TABS = [
  { key: 'today', label: '今日', fullLabel: '今日やる', icon: icons.today },
  { key: 'combos', label: 'コンボ', fullLabel: 'コンボメモ', icon: icons.combo },
  { key: 'neutrals', label: '立回り', fullLabel: '立ち回り', icon: icons.neutral },
  { key: 'matchups', label: '対策', fullLabel: 'キャラ対策', icon: icons.matchup },
  { key: 'frames', label: 'F表', fullLabel: 'フレーム表', icon: icons.frames },
  { key: 'cheat', label: 'カンペ', fullLabel: 'カンペ', icon: icons.cheat },
];

// App state. Persisted state goes through the same normalization as backup
// imports so a malformed saved payload cannot break rendering. Corrupt JSON
// was already quarantined by loadLocalState; only a truly absent state seeds.
const saved = loadLocalState();
let state;
try {
  state = saved && typeof saved === 'object' ? normalizeState(saved) : createInitialState();
} catch {
  quarantineLocalState(saved);
  state = createInitialState();
}

const ui = {
  tab: 'today',
  datasets: { SF6: null, GGST: null },
  expandedMoveKey: null,
  comboFilters: { char: 'ALL', mastery: 'ALL', verifyOnly: false, query: '' },
  neutralFilters: { char: 'ALL', distance: 'ALL', mastery: 'ALL', verifyOnly: false, query: '' },
  matchupFilters: { opponent: 'ALL', mastery: 'ALL', verifyOnly: false, query: '' },
  frameFilters: {
    // Viewed character is kept per game; initial value is the player's own
    // character for that game (validated against the dataset on load).
    charByGame: { SF6: state.settings.myChar.SF6, GGST: state.settings.myChar.GGST },
    category: 'all',
    quick: 'all',
    query: '',
  },
  modal: null,
  activeKb: null,
  sync: {
    session: null,
    status: 'logged_out', // 'logged_out' | 'syncing' | 'synced' | 'dirty' | 'error' | 'offline'
    error: '',
    lastSyncedAt: loadSyncMeta().lastSyncedAt,
  },
};

let pendingExternalState = null;

function isModalOpen() {
  return (document.getElementById('modal-root')?.childElementCount || 0) > 0;
}

/**
 * Persist state. Returns success; on failure shows an error toast so callers
 * can suppress their success toast. Any local write supersedes a held
 * cross-tab update, which is therefore discarded here.
 */
let syncPushTimer = null;
let isSyncRunning = false;

function getSyncBadgeMeta() {
  if (!isSupabaseConfigured()) return { cls: '', label: '同期未設定' };
  if (!ui.sync.session) return { cls: '', label: '未ログイン' };
  switch (ui.sync.status) {
    case 'syncing': return { cls: 'syncing', label: '同期中' };
    case 'synced': return { cls: 'synced', label: '同期済' };
    case 'dirty': return { cls: 'dirty', label: '未送信' };
    case 'offline': return { cls: 'offline', label: 'オフライン' };
    case 'error': return { cls: 'error', label: '同期エラー' };
    default: return { cls: '', label: '同期' };
  }
}

function updateHeaderSyncBadge() {
  const btn = document.getElementById('header-sync-btn');
  if (!btn) return;
  const meta = getSyncBadgeMeta();
  btn.innerHTML = `<span class="sync-dot ${meta.cls}"></span><span class="sync-dot-label">${esc(meta.label)}</span>`;
  btn.title = ui.sync.session
    ? `クラウド同期: ${meta.label}（${ui.sync.session.user.email}）`
    : `クラウド同期: ${meta.label}`;
}

function applyRemoteCloudState(next, { userId, updatedAt, message = 'クラウドから同期しました' } = {}) {
  state.settings = next.settings;
  state.combos = next.combos;
  state.neutrals = next.neutrals;
  state.matchups = next.matchups;
  saveLocalState(state);
  if (userId && updatedAt) {
    markSynced(userId, updatedAt);
    ui.sync.lastSyncedAt = updatedAt;
  }
  ui.comboFilters.char = 'ALL';
  ui.neutralFilters.char = 'ALL';
  ui.matchupFilters.opponent = 'ALL';
  ui.expandedMoveKey = null;
  if (isModalOpen()) {
    pendingExternalState = next;
  } else {
    renderShell();
  }
  showToast(message);
}

function scheduleCloudPush() {
  if (!ui.sync.session || !isSupabaseConfigured()) return;
  clearTimeout(syncPushTimer);
  ui.sync.status = navigator.onLine ? 'dirty' : 'offline';
  updateHeaderSyncBadge();
  syncPushTimer = setTimeout(() => {
    void pushToCloud();
  }, 1200);
}

async function pushToCloud({ silent = true } = {}) {
  const session = ui.sync.session;
  if (!session || !isSupabaseConfigured()) return false;
  if (!navigator.onLine) {
    ui.sync.status = 'offline';
    updateHeaderSyncBadge();
    return false;
  }
  ui.sync.status = 'syncing';
  ui.sync.error = '';
  updateHeaderSyncBadge();
  try {
    const updatedAt = await pushRemoteState(session.user.id, state);
    markSynced(session.user.id, updatedAt);
    ui.sync.lastSyncedAt = updatedAt;
    ui.sync.status = 'synced';
    updateHeaderSyncBadge();
    if (!silent) showToast('クラウドに保存しました');
    return true;
  } catch (err) {
    ui.sync.status = 'error';
    ui.sync.error = err?.message || 'クラウド保存に失敗しました';
    updateHeaderSyncBadge();
    if (!silent) showToast(`同期エラー: ${ui.sync.error}`, 'error');
    return false;
  }
}

async function syncWithCloud({ forceLoginCheck = false, silent = true } = {}) {
  const session = ui.sync.session;
  if (!session || !isSupabaseConfigured() || isSyncRunning) return;
  if (!navigator.onLine) {
    ui.sync.status = 'offline';
    updateHeaderSyncBadge();
    return;
  }
  isSyncRunning = true;
  ui.sync.status = 'syncing';
  ui.sync.error = '';
  updateHeaderSyncBadge();
  try {
    const userId = session.user.id;
    const remote = await fetchRemoteState(userId);
    const meta = loadSyncMeta();
    const action = decideSyncAction({
      meta,
      remoteUpdatedAt: remote.updatedAt,
      hasRemoteRow: remote.exists,
      userId,
      forceLoginCheck,
    });

    if (action === 'push') {
      const updatedAt = await pushRemoteState(userId, state);
      markSynced(userId, updatedAt);
      ui.sync.lastSyncedAt = updatedAt;
      ui.sync.status = 'synced';
      if (!silent) showToast('クラウドにアップロードしました');
    } else if (action === 'pull') {
      applyRemoteCloudState(remote.state, {
        userId,
        updatedAt: remote.updatedAt,
        message: 'クラウドの最新データを反映しました',
      });
      ui.sync.status = 'synced';
    } else if (action === 'conflict') {
      const remoteDate = remote.updatedAt ? new Date(remote.updatedAt).toLocaleString('ja-JP') : '不明';
      const r = remote.state;
      const useCloud = window.confirm(
        'クラウドとこの端末の両方にデータがあります。
' +
        `クラウド（${remoteDate}）: コンボ${r.combos.length}件 / 立ち回り${r.neutrals.length}件 / 対策${r.matchups.length}件
` +
        `この端末: コンボ${state.combos.length}件 / 立ち回り${state.neutrals.length}件 / 対策${state.matchups.length}件

` +
        'OK: クラウドのデータを使う（推奨）
キャンセル: この端末のデータでクラウドを上書きする'
      );
      if (useCloud) {
        backupLocalState(state);
        applyRemoteCloudState(remote.state, {
          userId,
          updatedAt: remote.updatedAt,
          message: 'クラウドのデータを読み込みました',
        });
        ui.sync.status = 'synced';
      } else {
        const confirmOverwrite = window.confirm('本当にこの端末のデータでクラウドを上書きしますか？');
        if (confirmOverwrite) {
          const updatedAt = await pushRemoteState(userId, state);
          markSynced(userId, updatedAt);
          ui.sync.lastSyncedAt = updatedAt;
          ui.sync.status = 'synced';
          showToast('この端末のデータでクラウドを上書きしました');
        } else {
          ui.sync.status = 'dirty';
        }
      }
    } else {
      ui.sync.lastSyncedAt = remote.updatedAt || meta.lastSyncedAt;
      ui.sync.status = 'synced';
      if (!silent) showToast('すでに最新状態です');
    }
  } catch (err) {
    ui.sync.status = 'error';
    ui.sync.error = err?.message || '同期に失敗しました';
    if (!silent) showToast(`同期エラー: ${ui.sync.error}`, 'error');
  } finally {
    isSyncRunning = false;
    updateHeaderSyncBadge();
  }
}

function persist() {
  pendingExternalState = null;
  const ok = saveLocalState(state);
  if (!ok) {
    showToast('保存に失敗しました（容量不足の可能性があります）。バックアップJSONを書き出してください。', 'error');
  } else {
    markLocalDirty();
    scheduleCloudPush();
  }
  return ok;
}

function applyExternalState(next) {
  state.settings = next.settings;
  state.combos = next.combos;
  state.neutrals = next.neutrals;
  state.matchups = next.matchups;
  ui.comboFilters.char = 'ALL';
  ui.neutralFilters.char = 'ALL';
  ui.matchupFilters.opponent = 'ALL';
  ui.expandedMoveKey = null;
  renderShell();
  showToast('他のタブでの変更を反映しました');
}

// Cross-tab sync: adopt other tabs' saves instead of overwriting them with
// this tab's stale copy. While a modal is open the update is held and
// applied on close, unless this tab saves first (see persist()).
window.addEventListener('storage', (e) => {
  if (e.key !== STATE_KEY || !e.newValue) return;
  let next;
  try {
    next = normalizeState(JSON.parse(e.newValue));
  } catch {
    return;
  }
  if (isModalOpen()) {
    pendingExternalState = next;
  } else {
    applyExternalState(next);
  }
});

function getGame() {
  return state.settings.game === 'GGST' ? 'GGST' : 'SF6';
}

function getMyChar() {
  const g = getGame();
  return state.settings.myChar[g] || (g === 'SF6' ? 'Ed' : 'Sol Badguy');
}

function getOppChar() {
  const g = getGame();
  return state.settings.opponentChar[g] || (g === 'SF6' ? 'Yasmine' : 'Ky Kiske');
}

function getRoster() {
  const g = getGame();
  const frameChars = (ui.datasets[g]?.characters || []).map((c) => c.character);
  return getMergedRoster(g, frameChars);
}

function applyTheme() {
  const g = getGame();
  document.documentElement.dataset.game = g;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', g === 'GGST' ? '#110d0e' : '#0c1016');
}

function destroyActiveKb() {
  if (ui.activeKb) {
    ui.activeKb.destroy();
    ui.activeKb = null;
  }
}

function renderShell() {
  applyTheme();
  const game = getGame();
  const dataset = ui.datasets[game];
  const myChar = getMyChar();
  const verBadge = dataset ? `v${dataset.version}` : 'データ未読込';

  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="app-shell">
      <header class="app-header">
        <div class="header-inner">
          <div class="brand">
            <div class="brand-mark">FG</div>
            <div class="brand-text-wrap">
              <span>FG Lab</span>
              <span class="brand-sub">${esc(game)} · ${esc(verBadge)}</span>
            </div>
          </div>

          <div class="game-switcher" role="group" aria-label="ゲーム切替">
            <button type="button" class="game-switch-btn ${game === 'SF6' ? 'active' : ''}" data-action="switch-game" data-game="SF6">SF6</button>
            <button type="button" class="game-switch-btn ${game === 'GGST' ? 'active' : ''}" data-action="switch-game" data-game="GGST">GGST</button>
          </div>

          <div class="header-spacer"></div>

          <button type="button" class="sync-dot-btn" id="header-sync-btn" data-action="open-settings" title="クラウド同期設定">
            <span class="sync-dot ${getSyncBadgeMeta().cls}"></span>
            <span class="sync-dot-label">${esc(getSyncBadgeMeta().label)}</span>
          </button>

          <button type="button" class="header-char-btn" data-action="open-settings" title="自キャラ・設定・バックアップ">
            <span class="header-char-label">自:</span>
            <span>${esc(getCharShortJp(game, myChar))}</span>
          </button>

          <button type="button" class="icon-btn" data-action="open-settings" aria-label="設定・インポート/エクスポート" title="設定・データ管理">
            ${icons.settings()}
          </button>
        </div>

        <nav class="desktop-nav" aria-label="メインナビゲーション">
          ${TABS.map((t) => `
            <button type="button" class="nav-tab ${ui.tab === t.key ? 'active' : ''}" data-action="go-tab" data-tab="${t.key}">
              <span style="width:16px;height:16px;display:inline-flex">${t.icon()}</span>
              <span>${esc(t.fullLabel)}</span>
            </button>
          `).join('')}
        </nav>
      </header>

      <main class="app-main" id="main-content">
        ${renderCurrentTab()}
      </main>

      <nav class="bottom-nav" aria-label="モバイルナビゲーション">
        ${TABS.map((t) => `
          <button type="button" class="bottom-nav-btn ${ui.tab === t.key ? 'active' : ''}" data-action="go-tab" data-tab="${t.key}">
            ${t.icon()}
            <span>${esc(t.label)}</span>
          </button>
        `).join('')}
      </nav>
    </div>

    <div id="modal-root"></div>
    <input type="file" id="hidden-frame-import" accept=".json,application/json" hidden />
    <input type="file" id="hidden-backup-import" accept=".json,application/json" hidden />
  `;

  bindGlobalViewEvents();
  bindTabEvents();
}

function renderCurrentTab() {
  const game = getGame();
  const roster = getRoster();
  const dataset = ui.datasets[game];
  const myChar = getMyChar();
  const oppChar = getOppChar();

  switch (ui.tab) {
    case 'today':
      return renderTodayModule({
        game,
        combos: state.combos,
        neutrals: state.neutrals,
        matchups: state.matchups,
        datasetVersion: dataset?.version,
      });
    case 'combos':
      return renderComboModule({
        game,
        combos: state.combos,
        roster,
        filters: ui.comboFilters,
      });
    case 'neutrals':
      return renderNeutralModule({
        game,
        neutrals: state.neutrals,
        roster,
        filters: ui.neutralFilters,
      });
    case 'matchups':
      return renderMatchupModule({
        game,
        matchups: state.matchups,
        roster,
        filters: ui.matchupFilters,
      });
    case 'frames':
      return renderFrameTableModule({
        game,
        dataset,
        myChar,
        combos: state.combos,
        filters: { ...ui.frameFilters, char: ui.frameFilters.charByGame[game] },
        expandedMoveKey: ui.expandedMoveKey,
      });
    case 'cheat':
      return renderCheatSheetModule({
        game,
        roster,
        myChar,
        oppChar,
        combos: state.combos,
        matchups: state.matchups,
        dataset,
      });
    default:
      return '';
  }
}

function rerenderMainOnly() {
  const main = document.getElementById('main-content');
  if (!main) {
    renderShell();
    return;
  }
  main.innerHTML = renderCurrentTab();
  bindTabEvents();
}

function getCollectionByType(type) {
  if (type === 'combo') return state.combos;
  if (type === 'neutral') return state.neutrals;
  if (type === 'matchup') return state.matchups;
  return null;
}

function bindGlobalViewEvents() {
  const frameInput = document.getElementById('hidden-frame-import');
  if (frameInput) {
    frameInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const json = await readFileAsJson(file);
        const record = prepareFrameDatasetImport(json);
        const existing = ui.datasets[record.game];
        const ok = window.confirm(
          `${record.game} フレームデータ（v${record.version}、${record.characters.length}キャラ・${record.totalMoves}技）を取り込みますか？\n` +
          (existing
            ? `現在の${record.game}データ（v${existing.version}、${existing.source === 'imported' ? 'インポート' : '同梱'}）は置き換えられます。`
            : 'このゲームのデータとして保存されます。')
        );
        if (!ok) return;
        const persisted = await saveFrameDatasetRecord(record);
        ui.datasets[record.game] = record;
        state.settings.game = record.game;
        const myChar = state.settings.myChar[record.game];
        ui.frameFilters.charByGame[record.game] = record.characters.some((c) => c.character === myChar)
          ? myChar
          : record.characters[0].character;
        const settingsSaved = persist();
        if (!persisted) {
          showToast('フレームデータを読み込みましたが保存できませんでした。再読み込みすると元に戻ります。', 'error');
        } else if (settingsSaved) {
          showToast(`${record.game} (v${record.version}) ${record.characters.length}キャラ・${record.totalMoves}技を読み込みました`);
        }
        ui.tab = 'frames';
        closeModal();
        renderShell();
      } catch (err) {
        showToast(err.message || 'フレームデータの読み込みに失敗しました', 'error');
      }
    });
  }

  const backupInput = document.getElementById('hidden-backup-import');
  if (backupInput) {
    backupInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const json = await readFileAsJson(file);
        const parsed = parseBackupPayload(json);
        const exportedLabel = parsed.exportedAt
          ? new Date(parsed.exportedAt).toLocaleString('ja-JP')
          : '不明';
        const ok = window.confirm(
          'バックアップを復元すると現在のメモはすべて置き換えられます。\n' +
          `復元内容: コンボ${parsed.combos.length}件 / 立ち回り${parsed.neutrals.length}件 / キャラ対策${parsed.matchups.length}件\n` +
          `書き出し日時: ${exportedLabel}\n` +
          `現在の内容: コンボ${state.combos.length}件 / 立ち回り${state.neutrals.length}件 / キャラ対策${state.matchups.length}件\n` +
          'よろしいですか？（復元前の状態は自動で退避されます）'
        );
        if (!ok) return;
        if (!backupLocalState(state)) {
          showToast('復元前の退避に失敗したため、復元を中止しました。', 'error');
          return;
        }
        state.settings = parsed.settings;
        state.combos = parsed.combos;
        state.neutrals = parsed.neutrals;
        state.matchups = parsed.matchups;
        ui.comboFilters.char = 'ALL';
        ui.neutralFilters.char = 'ALL';
        ui.matchupFilters.opponent = 'ALL';
        const savedOk = persist();
        if (savedOk) showToast('バックアップを復元しました');
        closeModal();
        renderShell();
      } catch (err) {
        showToast(err.message || 'バックアップ復元に失敗しました', 'error');
      }
    });
  }
}

function bindImeSafeSearch(el, onQuery) {
  if (!el) return;
  let isComposing = false;
  let timer = null;
  let lastValue = el.value;

  const emit = () => {
    if (!el.isConnected) return;
    if (el.value === lastValue) return;
    lastValue = el.value;
    onQuery(el.value);
  };

  el.addEventListener('compositionstart', () => {
    isComposing = true;
    clearTimeout(timer);
  });

  el.addEventListener('compositionend', () => {
    isComposing = false;
    clearTimeout(timer);
    emit();
  });

  el.addEventListener('input', (e) => {
    if (isComposing || e.isComposing) return;
    clearTimeout(timer);
    timer = setTimeout(emit, 120);
  });

  el.addEventListener('search', () => {
    if (isComposing) return;
    clearTimeout(timer);
    emit();
  });

  el.addEventListener('keydown', (e) => {
    if (isComposing || e.isComposing || e.keyCode === 229) return;
  });
}

function updateComboResults() {
  const game = getGame();
  const region = document.getElementById('combo-results-region');
  if (region) {
    region.innerHTML = renderComboResultsHtml({ game, combos: state.combos, filters: ui.comboFilters });
  }
  const summary = document.getElementById('combo-count-summary');
  if (summary) {
    const { gameCombos, filtered } = filterCombos(state.combos, game, ui.comboFilters);
    summary.textContent = renderComboCountText(filtered.length, gameCombos.length);
  }
}

function updateNeutralResults() {
  const game = getGame();
  const region = document.getElementById('neutral-results-region');
  if (region) {
    region.innerHTML = renderNeutralResultsHtml({ game, neutrals: state.neutrals, filters: ui.neutralFilters });
  }
  const summary = document.getElementById('neutral-count-summary');
  if (summary) {
    const { gameItems, filtered } = filterNeutrals(state.neutrals, game, ui.neutralFilters);
    summary.textContent = renderNeutralCountText(filtered.length, gameItems.length);
  }
}

function updateMatchupResults() {
  const game = getGame();
  const region = document.getElementById('matchup-results-region');
  if (region) {
    region.innerHTML = renderMatchupResultsHtml({ game, matchups: state.matchups, filters: ui.matchupFilters });
  }
  const summary = document.getElementById('matchup-count-summary');
  if (summary) {
    const { filtered } = filterMatchups(state.matchups, game, ui.matchupFilters);
    summary.textContent = renderMatchupCountText(filtered.length);
  }
}

function updateFrameResults() {
  const game = getGame();
  const dataset = ui.datasets[game];
  const region = document.getElementById('frame-results-region');
  if (!region || !dataset) return;
  region.innerHTML = renderFrameTableResultsHtml({
    game,
    dataset,
    myChar: getMyChar(),
    combos: state.combos,
    filters: { ...ui.frameFilters, char: ui.frameFilters.charByGame[game] },
    expandedMoveKey: ui.expandedMoveKey,
  });
}

function bindTabEvents() {
  const game = getGame();
  const roster = getRoster();
  const dataset = ui.datasets[game];

  // Combo filters
  attachCharSearch('combo-filter-char', {
    game,
    characters: roster,
    value: ui.comboFilters.char,
    allowAll: true,
    allLabel: 'すべてのキャラ',
    onSelect: (selected) => {
      ui.comboFilters.char = selected;
      updateComboResults();
    },
  });
  bindImeSafeSearch(document.getElementById('combo-filter-query'), (value) => {
    ui.comboFilters.query = value;
    updateComboResults();
  });

  // Neutral filters
  attachCharSearch('neutral-filter-char', {
    game,
    characters: roster,
    value: ui.neutralFilters.char,
    allowAll: true,
    allLabel: 'すべてのキャラ',
    onSelect: (selected) => {
      ui.neutralFilters.char = selected;
      updateNeutralResults();
    },
  });
  bindImeSafeSearch(document.getElementById('neutral-filter-query'), (value) => {
    ui.neutralFilters.query = value;
    updateNeutralResults();
  });

  // Matchup filters
  attachCharSearch('matchup-filter-opp', {
    game,
    characters: roster,
    value: ui.matchupFilters.opponent,
    allowAll: true,
    allLabel: 'すべての相手キャラ',
    onSelect: (selected) => {
      ui.matchupFilters.opponent = selected;
      updateMatchupResults();
    },
  });
  bindImeSafeSearch(document.getElementById('matchup-filter-query'), (value) => {
    ui.matchupFilters.query = value;
    updateMatchupResults();
  });

  // Frame table controls
  if (dataset?.characters?.length) {
    const activeChar = dataset.characters.some((c) => c.character === ui.frameFilters.charByGame[game])
      ? ui.frameFilters.charByGame[game]
      : dataset.characters[0].character;
    attachCharSearch('frame-char-search', {
      game,
      characters: dataset.characters.map((c) => c.character),
      value: activeChar,
      allowAll: false,
      onSelect: (selected) => {
        ui.frameFilters.charByGame[game] = selected;
        ui.expandedMoveKey = null;
        rerenderMainOnly();
      },
    });
  }
  bindImeSafeSearch(document.getElementById('frame-move-query'), (value) => {
    ui.frameFilters.query = value;
    ui.expandedMoveKey = null;
    updateFrameResults();
  });

  // Cheat sheet selectors
  attachCharSearch('cheat-my-char', {
    game,
    characters: roster,
    value: getMyChar(),
    allowAll: false,
    onSelect: (selected) => {
      state.settings.myChar[game] = selected;
      persist();
      renderShell();
    },
  });
  attachCharSearch('cheat-opp-char', {
    game,
    characters: roster,
    value: getOppChar(),
    allowAll: false,
    onSelect: (selected) => {
      state.settings.opponentChar[game] = selected;
      persist();
      rerenderMainOnly();
    },
  });
}

// Delegated click handler
document.addEventListener('click', (e) => {
  // Close any open character search dropdown if clicking outside
  if (!e.target.closest('.char-search-wrap')) {
    closeAllCharSearches();
  }

  // Filter chips
  const cm = e.target.closest('[data-combo-mastery]');
  if (cm) { ui.comboFilters.mastery = cm.dataset.comboMastery; rerenderMainOnly(); return; }
  if (e.target.closest('[data-combo-verify]')) { ui.comboFilters.verifyOnly = !ui.comboFilters.verifyOnly; rerenderMainOnly(); return; }

  const nd = e.target.closest('[data-neutral-dist]');
  if (nd) { ui.neutralFilters.distance = nd.dataset.neutralDist; rerenderMainOnly(); return; }
  const nm = e.target.closest('[data-neutral-mastery]');
  if (nm) { ui.neutralFilters.mastery = nm.dataset.neutralMastery; rerenderMainOnly(); return; }
  if (e.target.closest('[data-neutral-verify]')) { ui.neutralFilters.verifyOnly = !ui.neutralFilters.verifyOnly; rerenderMainOnly(); return; }

  const mm = e.target.closest('[data-matchup-mastery]');
  if (mm) { ui.matchupFilters.mastery = mm.dataset.matchupMastery; rerenderMainOnly(); return; }
  if (e.target.closest('[data-matchup-verify]')) { ui.matchupFilters.verifyOnly = !ui.matchupFilters.verifyOnly; rerenderMainOnly(); return; }

  const fq = e.target.closest('[data-frame-quick]');
  if (fq) { ui.frameFilters.quick = fq.dataset.frameQuick; ui.expandedMoveKey = null; rerenderMainOnly(); return; }
  const fc = e.target.closest('[data-frame-cat]');
  if (fc) { ui.frameFilters.category = fc.dataset.frameCat; ui.expandedMoveKey = null; rerenderMainOnly(); return; }

  // Action buttons
  const actBtn = e.target.closest('[data-action]');
  if (actBtn) {
    const action = actBtn.dataset.action;

    if (action === 'switch-game') {
      const targetGame = actBtn.dataset.game;
      if (targetGame === getGame()) return;
      state.settings.game = targetGame;
      ui.expandedMoveKey = null;
      // Character filters belong to the previous game's roster; the viewed
      // frame-table character is kept per game in charByGame.
      ui.comboFilters.char = 'ALL';
      ui.neutralFilters.char = 'ALL';
      ui.matchupFilters.opponent = 'ALL';
      persist();
      renderShell();
      showToast(`${targetGame} モードに切り替えました`);
      return;
    }

    if (action === 'go-tab') {
      ui.tab = actBtn.dataset.tab;
      renderShell();
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }

    if (action === 'open-cheatsheet') {
      const opp = actBtn.dataset.opp;
      if (opp) state.settings.opponentChar[getGame()] = opp;
      persist();
      ui.tab = 'cheat';
      renderShell();
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }

    if (action === 'toggle-pin') {
      const list = getCollectionByType(actBtn.dataset.type);
      const item = list?.find((x) => x.id === actBtn.dataset.id);
      if (item) {
        item.pinned = !item.pinned;
        item.updatedAt = new Date().toISOString();
        const savedOk = persist();
        rerenderMainOnly();
        if (savedOk) showToast(item.pinned ? '今日やるリストにピン留めしました' : 'ピン留めを解除しました');
      }
      return;
    }

    if (action === 'cycle-mastery') {
      const list = getCollectionByType(actBtn.dataset.type);
      const item = list?.find((x) => x.id === actBtn.dataset.id);
      if (item) {
        item.mastery = nextMastery(item.mastery);
        item.updatedAt = new Date().toISOString();
        persist();
        rerenderMainOnly();
      }
      return;
    }

    if (action === 'open-combo-modal') { openComboModal(null); return; }
    if (action === 'edit-combo') {
      const item = state.combos.find((x) => x.id === actBtn.dataset.id);
      if (item) openComboModal(item);
      return;
    }

    if (action === 'open-neutral-modal') { openNeutralModal(null); return; }
    if (action === 'edit-neutral') {
      const item = state.neutrals.find((x) => x.id === actBtn.dataset.id);
      if (item) openNeutralModal(item);
      return;
    }

    if (action === 'open-matchup-modal') {
      openMatchupModal(null, actBtn.dataset.opp || null);
      return;
    }
    if (action === 'edit-matchup') {
      const item = state.matchups.find((x) => x.id === actBtn.dataset.id);
      if (item) openMatchupModal(item);
      return;
    }

    if (action === 'quick-add-punish') {
      const opp = actBtn.dataset.opp;
      const move = actBtn.dataset.move;
      const gap = actBtn.dataset.gap;
      const game = getGame();
      const myChar = getMyChar();
      const line = `・${move}（-${gap}F）: 発生${gap}F以下の技で確反`;
      let mu = state.matchups.find((m) => m.game === game && m.opponent === opp && m.character === myChar);
      if (mu) {
        mu.punishMemo = mu.punishMemo ? `${mu.punishMemo}\n${line}` : line;
        mu.updatedAt = new Date().toISOString();
      } else {
        mu = {
          id: uid('mup'),
          game,
          character: myChar,
          opponent: opp,
          punishMemo: line,
          gimmickMemo: '',
          keyPoints: '',
          tags: ['確反'],
          mastery: 'unpracticed',
          pinned: true,
          needsVerify: false,
          updatedAt: new Date().toISOString(),
        };
        state.matchups.unshift(mu);
      }
      if (persist()) showToast(`${getCharShortJp(game, opp)}対策メモに確反を追記しました`);
      return;
    }

    if (action === 'open-settings') { openSettingsModal(); return; }
    if (action === 'close-modal') { closeModal(); return; }
    if (action === 'trigger-frame-import') {
      document.getElementById('hidden-frame-import')?.click();
      return;
    }
    if (action === 'trigger-backup-import') {
      document.getElementById('hidden-backup-import')?.click();
      return;
    }
    if (action === 'reset-bundled-frames') {
      void resetToBundledFrames();
      return;
    }
    if (action === 'export-backup') {
      const payload = createBackupPayload(state);
      const dateStr = new Date().toISOString().slice(0, 10);
      downloadJsonFile(`fglab-backup-${dateStr}.json`, payload);
      showToast('バックアップJSONを書き出しました');
      return;
    }
  }

  // Frame table row expand/collapse
  const rowEl = e.target.closest('[data-frame-expand]');
  if (rowEl && !e.target.closest('.frame-detail')) {
    const key = rowEl.dataset.frameExpand;
    ui.expandedMoveKey = ui.expandedMoveKey === key ? null : key;
    rerenderMainOnly();
  }
});

// =========================================================================
// Modals
// =========================================================================
function closeModal() {
  destroyActiveKb();
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';
  if (pendingExternalState) {
    const next = pendingExternalState;
    pendingExternalState = null;
    applyExternalState(next);
  }
}

function openComboModal(existing) {
  destroyActiveKb();
  const game = getGame();
  const roster = getRoster();
  const isEdit = Boolean(existing);

  let routeTokens = existing ? [...(existing.tokens || [])] : [];
  let routeRaw = existing?.raw || '';
  let okiTokens = existing ? [...(existing.okiTokens || [])] : [];
  let okiRaw = existing?.okiRaw || '';
  let kbTarget = 'route'; // 'route' | 'oki'

  const root = document.getElementById('modal-root');
  root.innerHTML = `
    <div class="modal-backdrop" id="modal-backdrop">
      <div class="modal-sheet" role="dialog" aria-modal="true" aria-label="${isEdit ? 'コンボ編集' : '新規コンボ'}">
        <div class="modal-head">
          <h2 class="modal-title">${isEdit ? 'コンボ編集' : '新規コンボ'}（${esc(game)}）</h2>
          <button type="button" class="icon-btn" data-action="close-modal" aria-label="閉じる">${icons.close()}</button>
        </div>

        <div class="modal-body">
          <div class="form-grid-2">
            <div class="field-group">
              <label class="field-label" for="cmb-char">キャラ</label>
              <select class="select" id="cmb-char">
                ${roster.map((r) => `<option value="${esc(r.en)}" ${(existing?.character || getMyChar()) === r.en ? 'selected' : ''}>${esc(formatCharLabel(game, r.en))}</option>`).join('')}
              </select>
            </div>
            <div class="field-group">
              <label class="field-label" for="cmb-startup">始動発生 (F) <span class="text-muted">確反リンク用</span></label>
              <input class="input text-mono" id="cmb-startup" type="number" min="1" max="99" placeholder="例: 4" value="${esc(existing?.startup ?? '')}" />
            </div>
          </div>

          <div class="field-group">
            <label class="field-label" for="cmb-title">タイトル</label>
            <input class="input" id="cmb-title" type="text" placeholder="例: 4F最速確定反撃 / 中足DR運び" value="${esc(existing?.title || '')}" />
          </div>

          <div class="field-group">
            <div class="field-label">
              <span>入力対象</span>
              <div class="seg-tabs">
                <button type="button" class="seg-tab active" data-kb-target="route">コンボ本体</button>
                <button type="button" class="seg-tab" data-kb-target="oki">起き攻め / セットプレイ</button>
              </div>
            </div>
            <div id="kb-mount"></div>
          </div>

          <div class="form-grid-2">
            <div class="field-group">
              <label class="field-label" for="cmb-mastery">習得ステータス</label>
              <select class="select" id="cmb-mastery">
                ${MASTERY_OPTIONS.map((m) => `<option value="${m.key}" ${(existing?.mastery || 'unpracticed') === m.key ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}
              </select>
            </div>
            <div class="field-group">
              <label class="field-label" for="cmb-tags">タグ（カンマ区切り）</label>
              <input class="input" id="cmb-tags" type="text" placeholder="確反, 4F, DR" value="${esc((existing?.tags || []).join(', '))}" />
            </div>
          </div>

          <div class="field-group">
            <label class="field-label" for="cmb-notes">補足メモ</label>
            <textarea class="textarea" id="cmb-notes" style="min-height:64px" placeholder="距離・ダメージ・注意点など...">${esc(existing?.notes || '')}</textarea>
          </div>

          <div class="form-grid-2">
            <label class="toggle-row">
              <span style="font-size:13px;font-weight:700">今日やるピン留め</span>
              <input class="switch-input" type="checkbox" id="cmb-pin" ${existing?.pinned ? 'checked' : ''} />
            </label>
            <label class="toggle-row">
              <span style="font-size:13px;font-weight:700;color:var(--verify-fg)">要再検証</span>
              <input class="switch-input" type="checkbox" id="cmb-verify" ${existing?.needsVerify ? 'checked' : ''} />
            </label>
          </div>
        </div>

        <div class="modal-foot">
          ${isEdit ? `<button type="button" class="btn btn-danger btn-sm" id="cmb-delete">削除</button>` : '<span></span>'}
          <div style="display:flex;gap:8px">
            <button type="button" class="btn btn-secondary" data-action="close-modal">キャンセル</button>
            <button type="button" class="btn btn-primary" id="cmb-save">保存</button>
          </div>
        </div>
      </div>
    </div>
  `;

  const mountKb = () => {
    destroyActiveKb();
    const mount = document.getElementById('kb-mount');
    ui.activeKb = createComboKeyboard(mount, {
      game,
      initialTokens: kbTarget === 'route' ? routeTokens : okiTokens,
      placeholder: kbTarget === 'route'
        ? 'コンボを入力（▶で接続・トークンタップで位置移動）'
        : '起き攻め・フレーム消費を ▶ 表記で入力',
      onChange: (toks, raw) => {
        if (kbTarget === 'route') { routeTokens = toks; routeRaw = raw; }
        else { okiTokens = toks; okiRaw = raw; }
      },
    });
  };
  mountKb();

  root.querySelectorAll('[data-kb-target]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextTarget = btn.dataset.kbTarget;
      if (nextTarget === kbTarget) return;
      kbTarget = nextTarget;
      root.querySelectorAll('[data-kb-target]').forEach((b) => b.classList.toggle('active', b === btn));
      mountKb();
    });
  });

  document.getElementById('cmb-save').addEventListener('click', () => {
    const title = document.getElementById('cmb-title').value.trim();
    const startupVal = document.getElementById('cmb-startup').value;
    const startup = startupVal ? Number(startupVal) : null;
    const tags = document.getElementById('cmb-tags').value.split(',').map((s) => s.trim()).filter(Boolean);

    const record = {
      id: existing?.id || uid('cmb'),
      game,
      character: document.getElementById('cmb-char').value,
      title: title || (routeRaw ? routeRaw.slice(0, 28) : '無題コンボ'),
      tokens: routeTokens,
      raw: routeRaw,
      okiTokens,
      okiRaw,
      startup: startup && startup > 0 ? startup : null,
      tags,
      mastery: document.getElementById('cmb-mastery').value,
      pinned: document.getElementById('cmb-pin').checked,
      needsVerify: document.getElementById('cmb-verify').checked,
      notes: document.getElementById('cmb-notes').value.trim(),
      updatedAt: new Date().toISOString(),
    };

    if (isEdit) {
      const idx = state.combos.findIndex((c) => c.id === existing.id);
      if (idx >= 0) state.combos[idx] = record;
    } else {
      state.combos.unshift(record);
    }
    const savedOk = persist();
    closeModal();
    rerenderMainOnly();
    if (savedOk) showToast('コンボを保存しました');
  });

  const delBtn = document.getElementById('cmb-delete');
  if (delBtn) {
    delBtn.addEventListener('click', () => {
      const name = existing.title || 'コンボ';
      if (!window.confirm(`「${name}」を削除しますか？この操作は取り消せません。`)) return;
      state.combos = state.combos.filter((x) => x.id !== existing.id);
      const savedOk = persist();
      closeModal();
      rerenderMainOnly();
      if (savedOk) showToast('コンボを削除しました');
    });
  }

  document.getElementById('modal-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'modal-backdrop') closeModal();
  });
}

function openNeutralModal(existing) {
  destroyActiveKb();
  const game = getGame();
  const roster = getRoster();
  const isEdit = Boolean(existing);

  const root = document.getElementById('modal-root');
  root.innerHTML = `
    <div class="modal-backdrop" id="modal-backdrop">
      <div class="modal-sheet" role="dialog" aria-modal="true" aria-label="${isEdit ? '立ち回り編集' : '新規立ち回りメモ'}">
        <div class="modal-head">
          <h2 class="modal-title">${isEdit ? '立ち回りメモ編集' : '新規立ち回りメモ'}（${esc(game)}）</h2>
          <button type="button" class="icon-btn" data-action="close-modal">${icons.close()}</button>
        </div>

        <div class="modal-body">
          <div class="form-grid-2">
            <div class="field-group">
              <label class="field-label" for="ntl-char">キャラ</label>
              <select class="select" id="ntl-char">
                ${roster.map((r) => `<option value="${esc(r.en)}" ${(existing?.character || getMyChar()) === r.en ? 'selected' : ''}>${esc(formatCharLabel(game, r.en))}</option>`).join('')}
              </select>
            </div>
            <div class="field-group">
              <label class="field-label" for="ntl-dist">距離</label>
              <select class="select" id="ntl-dist">
                ${DISTANCE_OPTIONS.map((d) => `<option value="${esc(d)}" ${(existing?.distance || '中距離') === d ? 'selected' : ''}>${esc(d)}</option>`).join('')}
              </select>
            </div>
          </div>

          <div class="field-group">
            <label class="field-label" for="ntl-title">タイトル</label>
            <input class="input" id="ntl-title" type="text" placeholder="例: 中距離の差し返し基準" value="${esc(existing?.title || '')}" />
          </div>

          <div class="field-group">
            <label class="field-label" for="ntl-body">内容（通常テキスト入力）</label>
            <textarea class="textarea" id="ntl-body" style="min-height:140px" placeholder="意識すること、狙う技、注意点など...">${esc(existing?.body || '')}</textarea>
          </div>

          <div class="form-grid-2">
            <div class="field-group">
              <label class="field-label" for="ntl-mastery">習得ステータス</label>
              <select class="select" id="ntl-mastery">
                ${MASTERY_OPTIONS.map((m) => `<option value="${m.key}" ${(existing?.mastery || 'unpracticed') === m.key ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}
              </select>
            </div>
            <div class="field-group">
              <label class="field-label" for="ntl-tags">タグ（カンマ区切り）</label>
              <input class="input" id="ntl-tags" type="text" placeholder="牽制, 対空" value="${esc((existing?.tags || []).join(', '))}" />
            </div>
          </div>

          <div class="form-grid-2">
            <label class="toggle-row">
              <span style="font-size:13px;font-weight:700">今日やるピン留め</span>
              <input class="switch-input" type="checkbox" id="ntl-pin" ${existing?.pinned ? 'checked' : ''} />
            </label>
            <label class="toggle-row">
              <span style="font-size:13px;font-weight:700;color:var(--verify-fg)">要再検証</span>
              <input class="switch-input" type="checkbox" id="ntl-verify" ${existing?.needsVerify ? 'checked' : ''} />
            </label>
          </div>
        </div>

        <div class="modal-foot">
          ${isEdit ? `<button type="button" class="btn btn-danger btn-sm" id="ntl-delete">削除</button>` : '<span></span>'}
          <div style="display:flex;gap:8px">
            <button type="button" class="btn btn-secondary" data-action="close-modal">キャンセル</button>
            <button type="button" class="btn btn-primary" id="ntl-save">保存</button>
          </div>
        </div>
      </div>
    </div>
  `;

  document.getElementById('ntl-save').addEventListener('click', () => {
    const title = document.getElementById('ntl-title').value.trim();
    const record = {
      id: existing?.id || uid('ntl'),
      game,
      character: document.getElementById('ntl-char').value,
      distance: document.getElementById('ntl-dist').value,
      title: title || '無題メモ',
      body: document.getElementById('ntl-body').value.trim(),
      tags: document.getElementById('ntl-tags').value.split(',').map((s) => s.trim()).filter(Boolean),
      mastery: document.getElementById('ntl-mastery').value,
      pinned: document.getElementById('ntl-pin').checked,
      needsVerify: document.getElementById('ntl-verify').checked,
      updatedAt: new Date().toISOString(),
    };
    if (isEdit) {
      const idx = state.neutrals.findIndex((n) => n.id === existing.id);
      if (idx >= 0) state.neutrals[idx] = record;
    } else {
      state.neutrals.unshift(record);
    }
    const savedOk = persist();
    closeModal();
    rerenderMainOnly();
    if (savedOk) showToast('立ち回りメモを保存しました');
  });

  const delBtn = document.getElementById('ntl-delete');
  if (delBtn) {
    delBtn.addEventListener('click', () => {
      const name = existing.title || '立ち回りメモ';
      if (!window.confirm(`「${name}」を削除しますか？この操作は取り消せません。`)) return;
      state.neutrals = state.neutrals.filter((x) => x.id !== existing.id);
      const savedOk = persist();
      closeModal();
      rerenderMainOnly();
      if (savedOk) showToast('立ち回りメモを削除しました');
    });
  }

  document.getElementById('modal-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'modal-backdrop') closeModal();
  });
}

function openMatchupModal(existing, presetOpp = null) {
  destroyActiveKb();
  const game = getGame();
  const roster = getRoster();
  const isEdit = Boolean(existing);

  const root = document.getElementById('modal-root');
  root.innerHTML = `
    <div class="modal-backdrop" id="modal-backdrop">
      <div class="modal-sheet" role="dialog" aria-modal="true" aria-label="${isEdit ? 'キャラ対策編集' : '新規キャラ対策'}">
        <div class="modal-head">
          <h2 class="modal-title">${isEdit ? 'キャラ対策編集' : '新規キャラ対策'}（${esc(game)}）</h2>
          <button type="button" class="icon-btn" data-action="close-modal">${icons.close()}</button>
        </div>

        <div class="modal-body">
          <div class="form-grid-2">
            <div class="field-group">
              <label class="field-label" for="mup-char">自キャラ</label>
              <select class="select" id="mup-char">
                ${roster.map((r) => `<option value="${esc(r.en)}" ${(existing?.character || getMyChar()) === r.en ? 'selected' : ''}>${esc(formatCharLabel(game, r.en))}</option>`).join('')}
              </select>
            </div>
            <div class="field-group">
              <label class="field-label" for="mup-opp">相手キャラ</label>
              <select class="select" id="mup-opp">
                ${roster.map((r) => `<option value="${esc(r.en)}" ${(existing?.opponent || presetOpp || getOppChar()) === r.en ? 'selected' : ''}>${esc(formatCharLabel(game, r.en))}</option>`).join('')}
              </select>
            </div>
          </div>

          <div class="field-group">
            <label class="field-label" for="mup-key">要点メモ（カンペで大きく表示）</label>
            <textarea class="textarea" id="mup-key" placeholder="この組み合わせで絶対に忘れないこと...">${esc(existing?.keyPoints || '')}</textarea>
          </div>

          <div class="field-group">
            <label class="field-label" for="mup-punish">確定反撃メモ</label>
            <textarea class="textarea" id="mup-punish" placeholder="ガード後に確定する技と返し方...">${esc(existing?.punishMemo || '')}</textarea>
          </div>

          <div class="field-group">
            <label class="field-label" for="mup-gimmick">ぼったくり対策</label>
            <textarea class="textarea" id="mup-gimmick" placeholder="割り込みポイント・見てから返せる連携など...">${esc(existing?.gimmickMemo || '')}</textarea>
          </div>

          <div class="form-grid-2">
            <div class="field-group">
              <label class="field-label" for="mup-mastery">習得ステータス</label>
              <select class="select" id="mup-mastery">
                ${MASTERY_OPTIONS.map((m) => `<option value="${m.key}" ${(existing?.mastery || 'unpracticed') === m.key ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}
              </select>
            </div>
            <div class="field-group">
              <label class="field-label" for="mup-tags">タグ（カンマ区切り）</label>
              <input class="input" id="mup-tags" type="text" placeholder="要研究, ランクマ頻出" value="${esc((existing?.tags || []).join(', '))}" />
            </div>
          </div>

          <div class="form-grid-2">
            <label class="toggle-row">
              <span style="font-size:13px;font-weight:700">今日やるピン留め</span>
              <input class="switch-input" type="checkbox" id="mup-pin" ${existing?.pinned ? 'checked' : ''} />
            </label>
            <label class="toggle-row">
              <span style="font-size:13px;font-weight:700;color:var(--verify-fg)">要再検証</span>
              <input class="switch-input" type="checkbox" id="mup-verify" ${existing?.needsVerify ? 'checked' : ''} />
            </label>
          </div>
        </div>

        <div class="modal-foot">
          ${isEdit ? `<button type="button" class="btn btn-danger btn-sm" id="mup-delete">削除</button>` : '<span></span>'}
          <div style="display:flex;gap:8px">
            <button type="button" class="btn btn-secondary" data-action="close-modal">キャンセル</button>
            <button type="button" class="btn btn-primary" id="mup-save">保存</button>
          </div>
        </div>
      </div>
    </div>
  `;

  document.getElementById('mup-save').addEventListener('click', () => {
    const record = {
      id: existing?.id || uid('mup'),
      game,
      character: document.getElementById('mup-char').value,
      opponent: document.getElementById('mup-opp').value,
      keyPoints: document.getElementById('mup-key').value.trim(),
      punishMemo: document.getElementById('mup-punish').value.trim(),
      gimmickMemo: document.getElementById('mup-gimmick').value.trim(),
      tags: document.getElementById('mup-tags').value.split(',').map((s) => s.trim()).filter(Boolean),
      mastery: document.getElementById('mup-mastery').value,
      pinned: document.getElementById('mup-pin').checked,
      needsVerify: document.getElementById('mup-verify').checked,
      updatedAt: new Date().toISOString(),
    };
    if (isEdit) {
      const idx = state.matchups.findIndex((m) => m.id === existing.id);
      if (idx >= 0) state.matchups[idx] = record;
    } else {
      state.matchups.unshift(record);
    }
    const savedOk = persist();
    closeModal();
    rerenderMainOnly();
    if (savedOk) showToast('キャラ対策メモを保存しました');
  });

  const delBtn = document.getElementById('mup-delete');
  if (delBtn) {
    delBtn.addEventListener('click', () => {
      const name = existing.title || 'キャラ対策メモ';
      if (!window.confirm(`「${name}」を削除しますか？この操作は取り消せません。`)) return;
      state.matchups = state.matchups.filter((x) => x.id !== existing.id);
      const savedOk = persist();
      closeModal();
      rerenderMainOnly();
      if (savedOk) showToast('キャラ対策メモを削除しました');
    });
  }

  document.getElementById('modal-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'modal-backdrop') closeModal();
  });
}

function renderSyncSettingsHtml() {
  const cfg = getSupabaseConfig();
  const session = ui.sync.session;
  const meta = getSyncBadgeMeta();
  const lastSyncLabel = ui.sync.lastSyncedAt
    ? new Date(ui.sync.lastSyncedAt).toLocaleString('ja-JP')
    : '未同期';

  if (!cfg) {
    return `
      <div class="field-group">
        <span class="field-label">クラウド同期（Supabase）</span>
        <div class="sync-card">
          <div class="sync-meta-text">
            Supabase の Project URL と Anon Key を設定すると、iPad / iPhone 間でメモを同期できます。GitHub Secrets（<code>VITE_SUPABASE_URL</code> / <code>VITE_SUPABASE_ANON_KEY</code>）に設定しておけば、各端末での入力は不要です。
          </div>
          <input class="input text-mono" id="sb-url-input" type="url" placeholder="https://xxxxx.supabase.co" autocomplete="off" />
          <input class="input text-mono" id="sb-key-input" type="text" placeholder="eyJ... (anon public key)" autocomplete="off" />
          <button type="button" class="btn btn-primary btn-sm" id="sb-save-config">接続設定を保存</button>
        </div>
      </div>
    `;
  }

  if (!session) {
    return `
      <div class="field-group">
        <span class="field-label">クラウド同期（Supabase）</span>
        <div class="sync-card">
          <div class="sync-card-head">
            <span class="sync-meta-text">ログインするとこの端末とクラウドを同期します</span>
            ${cfg.source === 'runtime' ? `<button type="button" class="btn btn-secondary btn-sm" id="sb-clear-config">接続先リセット</button>` : ''}
          </div>
          <input class="input" id="sb-email" type="email" placeholder="メールアドレス" autocomplete="email" />
          <input class="input" id="sb-password" type="password" placeholder="パスワード（6文字以上）" autocomplete="current-password" />
          <div class="form-grid-2">
            <button type="button" class="btn btn-primary" id="sb-login-btn">ログイン</button>
            <button type="button" class="btn btn-secondary" id="sb-signup-btn">新規登録</button>
          </div>
          <span class="sync-meta-text">※ iPad / iPhone のホーム画面PWAで確実に使うため、メール＋パスワード方式を採用しています。</span>
          <div class="sync-error-text" id="sb-auth-error" hidden></div>
        </div>
      </div>
    `;
  }

  return `
    <div class="field-group">
      <span class="field-label">クラウド同期（Supabase）</span>
      <div class="sync-card">
        <div class="sync-card-head">
          <span class="sync-email">${esc(session.user.email || 'ログイン中')}</span>
          <span class="badge badge-ver"><span class="sync-dot ${meta.cls}" style="display:inline-block;margin-right:4px"></span>${esc(meta.label)}</span>
        </div>
        <div class="sync-meta-text">最終同期: ${esc(lastSyncLabel)}</div>
        ${ui.sync.error ? `<div class="sync-error-text">${esc(ui.sync.error)}</div>` : ''}
        <div class="form-grid-2">
          <button type="button" class="btn btn-primary btn-sm" id="sb-sync-now">今すぐ同期</button>
          <button type="button" class="btn btn-secondary btn-sm" id="sb-logout-btn">ログアウト</button>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="sb-force-pull">クラウドから強制上書き読込</button>
      </div>
    </div>
  `;
}

function bindSyncSettingsEvents() {
  const saveCfgBtn = document.getElementById('sb-save-config');
  if (saveCfgBtn) {
    saveCfgBtn.addEventListener('click', () => {
      const url = document.getElementById('sb-url-input')?.value || '';
      const key = document.getElementById('sb-key-input')?.value || '';
      try {
        saveRuntimeConfig(url, key);
        showToast('Supabase 接続設定を保存しました');
        openSettingsModal();
        updateHeaderSyncBadge();
      } catch (err) {
        showToast(err.message || '設定の保存に失敗しました', 'error');
      }
    });
  }

  const clearCfgBtn = document.getElementById('sb-clear-config');
  if (clearCfgBtn) {
    clearCfgBtn.addEventListener('click', () => {
      clearRuntimeConfig();
      ui.sync.session = null;
      ui.sync.status = 'logged_out';
      openSettingsModal();
      updateHeaderSyncBadge();
    });
  }

  const showAuthError = (msg) => {
    const el = document.getElementById('sb-auth-error');
    if (!el) return;
    el.textContent = msg;
    el.hidden = !msg;
  };

  const loginBtn = document.getElementById('sb-login-btn');
  if (loginBtn) {
    loginBtn.addEventListener('click', async () => {
      const email = document.getElementById('sb-email')?.value || '';
      const password = document.getElementById('sb-password')?.value || '';
      if (!email || !password) { showAuthError('メールアドレスとパスワードを入力してください。'); return; }
      loginBtn.disabled = true;
      showAuthError('');
      try {
        const data = await signInWithEmailPassword(email, password);
        ui.sync.session = data?.session || null;
        if (ui.sync.session) {
          showToast('ログインしました。同期を確認しています...');
          openSettingsModal();
          await syncWithCloud({ forceLoginCheck: true, silent: false });
          if (isModalOpen()) openSettingsModal();
        }
      } catch (err) {
        showAuthError(err?.message || 'ログインに失敗しました');
      } finally {
        loginBtn.disabled = false;
      }
    });
  }

  const signupBtn = document.getElementById('sb-signup-btn');
  if (signupBtn) {
    signupBtn.addEventListener('click', async () => {
      const email = document.getElementById('sb-email')?.value || '';
      const password = document.getElementById('sb-password')?.value || '';
      if (!email || password.length < 6) {
        showAuthError('メールアドレスと6文字以上のパスワードを入力してください。');
        return;
      }
      signupBtn.disabled = true;
      showAuthError('');
      try {
        const data = await signUpWithEmailPassword(email, password);
        if (data?.session) {
          ui.sync.session = data.session;
          showToast('アカウントを作成してログインしました');
          openSettingsModal();
          await syncWithCloud({ forceLoginCheck: false, silent: false });
          if (isModalOpen()) openSettingsModal();
        } else {
          showToast('確認メールを送信しました。メール内のリンクを開いてからログインしてください。');
          showAuthError('確認メールを送信しました。認証後にログインしてください。');
        }
      } catch (err) {
        showAuthError(err?.message || '新規登録に失敗しました');
      } finally {
        signupBtn.disabled = false;
      }
    });
  }

  const syncNowBtn = document.getElementById('sb-sync-now');
  if (syncNowBtn) {
    syncNowBtn.addEventListener('click', async () => {
      syncNowBtn.disabled = true;
      await syncWithCloud({ forceLoginCheck: false, silent: false });
      if (document.getElementById('sb-sync-now')) openSettingsModal();
    });
  }

  const forcePullBtn = document.getElementById('sb-force-pull');
  if (forcePullBtn) {
    forcePullBtn.addEventListener('click', async () => {
      if (!ui.sync.session) return;
      if (!window.confirm('この端末のメモをクラウドの内容で上書きしますか？（直前のデータはローカルに退避されます）')) return;
      try {
        const remote = await fetchRemoteState(ui.sync.session.user.id);
        if (!remote.exists) {
          showToast('クラウドにまだデータがありません', 'error');
          return;
        }
        backupLocalState(state);
        applyRemoteCloudState(remote.state, {
          userId: ui.sync.session.user.id,
          updatedAt: remote.updatedAt,
          message: 'クラウドのデータで上書きしました',
        });
        ui.sync.status = 'synced';
        closeModal();
        renderShell();
      } catch (err) {
        showToast(err?.message || 'クラウド読み込みに失敗しました', 'error');
      }
    });
  }

  const logoutBtn = document.getElementById('sb-logout-btn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      try {
        clearTimeout(syncPushTimer);
        await signOutAccount();
        ui.sync.session = null;
        ui.sync.status = 'logged_out';
        ui.sync.error = '';
        clearSyncMeta();
        showToast('ログアウトしました');
        openSettingsModal();
        updateHeaderSyncBadge();
      } catch (err) {
        showToast(err?.message || 'ログアウトに失敗しました', 'error');
      }
    });
  }
}

function openSettingsModal() {
  destroyActiveKb();
  const game = getGame();
  const roster = getRoster();
  const sf6Ds = ui.datasets.SF6;
  const ggstDs = ui.datasets.GGST;

  const root = document.getElementById('modal-root');
  root.innerHTML = `
    <div class="modal-backdrop" id="modal-backdrop">
      <div class="modal-sheet" role="dialog" aria-modal="true" aria-label="設定とデータ管理">
        <div class="modal-head">
          <h2 class="modal-title">設定・データ管理</h2>
          <button type="button" class="icon-btn" data-action="close-modal">${icons.close()}</button>
        </div>

        <div class="modal-body">
          ${renderSyncSettingsHtml()}

          <div class="divider"></div>

          <div class="field-group">
            <label class="field-label" for="set-my-char">メイン自キャラ（${esc(game)}）</label>
            <select class="select" id="set-my-char">
              ${roster.map((r) => `<option value="${esc(r.en)}" ${getMyChar() === r.en ? 'selected' : ''}>${esc(formatCharLabel(game, r.en))}</option>`).join('')}
            </select>
          </div>

          <div class="divider"></div>

          <div class="field-group">
            <span class="field-label">フレームデータ読み込み状況（IndexedDB保存）</span>
            <div class="oki-block">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <strong>SF6</strong>
                ${sf6Ds
                  ? `<span class="badge badge-ver">v${esc(sf6Ds.version)} (${sf6Ds.characters.length}キャラ / ${esc(sf6Ds.totalMoves)}技・${sf6Ds.source === 'imported' ? 'インポート' : '同梱'})</span>`
                  : `<span class="badge badge-unpracticed">未読み込み</span>`}
              </div>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px">
                <strong>GGST</strong>
                ${ggstDs
                  ? `<span class="badge badge-ver">v${esc(ggstDs.version)} (${ggstDs.characters.length}キャラ / ${esc(ggstDs.totalMoves)}技・${ggstDs.source === 'imported' ? 'インポート' : '同梱'})</span>`
                  : `<span class="badge badge-unpracticed">未読み込み（Ver.2.04 JSON対応）</span>`}
              </div>
            </div>
            <button type="button" class="btn btn-primary" data-action="trigger-frame-import">フレームデータJSONを追加 / 更新インポート</button>
            <span class="text-muted" style="font-size:11px">SF6 / GGST 共通スキーマのJSONファイルを読み込むと自動で切り替えて保存します。インポートしたデータは自動更新で上書きされません。</span>
            <button type="button" class="btn btn-secondary" data-action="reset-bundled-frames">同梱フレームデータに戻す</button>
            <span class="text-muted" style="font-size:11px">インポートしたフレームデータを削除し、SF6 / GGST とも同梱データを読み直します。</span>
          </div>

          <div class="divider"></div>

          <div class="field-group">
            <span class="field-label">全メモ・設定・ピン留めのバックアップ</span>
            <div class="form-grid-2">
              <button type="button" class="btn btn-secondary" data-action="export-backup">JSONエクスポート</button>
              <button type="button" class="btn btn-secondary" data-action="trigger-backup-import">JSONインポート</button>
            </div>
          </div>
        </div>

        <div class="modal-foot">
          <span class="text-muted text-mono" style="font-size:11px">FG Lab v1 · Local-first PWA</span>
          <button type="button" class="btn btn-primary" id="set-done">完了</button>
        </div>
      </div>
    </div>
  `;

  bindSyncSettingsEvents();

  document.getElementById('set-my-char').addEventListener('change', (e) => {
    state.settings.myChar[game] = e.target.value;
    persist();
  });

  document.getElementById('set-done').addEventListener('click', () => {
    closeModal();
    renderShell();
  });

  document.getElementById('modal-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'modal-backdrop') {
      closeModal();
      renderShell();
    }
  });
}

async function resetToBundledFrames() {
  const ok = window.confirm(
    'インポートしたフレームデータを削除して、SF6 / GGST とも同梱データに戻しますか？'
  );
  if (!ok) return;
  await Promise.all([idbDeleteFrameDataset('SF6'), idbDeleteFrameDataset('GGST')]);
  const results = await Promise.allSettled([
    loadFrameDataset('SF6', { forceBundled: true }),
    loadFrameDataset('GGST', { forceBundled: true }),
  ]);
  const games = ['SF6', 'GGST'];
  let allOk = true;
  results.forEach((result, i) => {
    const game = games[i];
    if (result.status === 'fulfilled') {
      ui.datasets[game] = result.value;
      const ds = result.value;
      if (ds?.characters?.length && !ds.characters.some((c) => c.character === ui.frameFilters.charByGame[game])) {
        const myChar = state.settings.myChar[game];
        ui.frameFilters.charByGame[game] = ds.characters.some((c) => c.character === myChar)
          ? myChar
          : ds.characters[0].character;
      }
    } else {
      allOk = false;
      ui.datasets[game] = null;
      showToast(`${game}の同梱フレームデータの読み込みに失敗しました`, 'error');
    }
  });
  closeModal();
  renderShell();
  if (allOk) showToast('同梱フレームデータに戻しました');
}

// =========================================================================
// Bootstrap
// =========================================================================
async function bootstrap() {
  renderShell();
  const games = ['SF6', 'GGST'];
  const results = await Promise.allSettled(games.map((g) => loadFrameDataset(g)));
  results.forEach((result, i) => {
    const game = games[i];
    if (result.status === 'fulfilled') {
      ui.datasets[game] = result.value;
      const ds = result.value;
      if (ds?.characters?.length && !ds.characters.some((c) => c.character === ui.frameFilters.charByGame[game])) {
        ui.frameFilters.charByGame[game] = ds.characters[0].character;
      }
    } else {
      showToast(`${game}フレームデータの読み込みに失敗しました`, 'error');
    }
  });
  renderShell();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  // Restore Supabase session and sync on boot / app resume (iPad / iPhone PWA)
  if (isSupabaseConfigured()) {
    try {
      const session = await getCurrentSession();
      ui.sync.session = session;
      if (session) {
        await syncWithCloud({ forceLoginCheck: false, silent: true });
      }
    } catch {
      ui.sync.status = 'error';
      updateHeaderSyncBadge();
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && ui.sync.session) {
      void syncWithCloud({ forceLoginCheck: false, silent: true });
    }
  });
  window.addEventListener('online', () => {
    if (ui.sync.session) {
      void syncWithCloud({ forceLoginCheck: false, silent: true });
    }
  });
  window.addEventListener('offline', () => {
    if (ui.sync.session) {
      ui.sync.status = 'offline';
      updateHeaderSyncBadge();
    }
  });
}

bootstrap();

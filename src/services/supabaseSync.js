// Supabase Auth & Cloud Sync service for FG Lab (local-first PWA).
//
// Design:
// - Reads VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY at build time (GitHub
//   Actions secrets or .env.local). If absent, falls back to runtime config
//   entered in the Settings modal (localStorage).
// - Persists memos & settings as a single validated JSONB row per user in
//   `public.fglab_user_states` (frame data stays local in IndexedDB).
// - Uses `normalizeState()` on fetched payloads so malformed cloud data cannot
//   break rendering.

import { createClient } from '@supabase/supabase-js';
import { normalizeState } from './stateData.js';

export const SUPABASE_TABLE = 'fglab_user_states';
export const SUPABASE_CONFIG_KEY = 'fglab_supabase_config_v1';
export const SYNC_META_KEY = 'fglab_sync_meta_v1';

let cachedClient = null;
let cachedKey = '';

function safeStorageGet(key) {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeStorageSet(key, value) {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function safeStorageRemove(key) {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function normalizeSupabaseUrl(raw) {
  const s = String(raw || '').trim().replace(/\/+$/, '');
  if (!s) return '';
  try {
    const parsed = new URL(s);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

function getEnvConfig() {
  // Guard for Node test environment where import.meta.env is undefined.
  const env = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {};
  const url = normalizeSupabaseUrl(env.VITE_SUPABASE_URL || '');
  const anonKey = String(env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (url && anonKey) return { url, anonKey, source: 'env' };
  return null;
}

export function getRuntimeConfig() {
  const raw = safeStorageGet(SUPABASE_CONFIG_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    const url = normalizeSupabaseUrl(parsed?.url || '');
    const anonKey = String(parsed?.anonKey || '').trim();
    if (url && anonKey) return { url, anonKey, source: 'runtime' };
  } catch {
    // ignore malformed runtime config
  }
  return null;
}

export function getSupabaseConfig() {
  return getEnvConfig() || getRuntimeConfig();
}

export function isSupabaseConfigured() {
  return Boolean(getSupabaseConfig());
}

export function saveRuntimeConfig(rawUrl, rawAnonKey) {
  const url = normalizeSupabaseUrl(rawUrl);
  const anonKey = String(rawAnonKey || '').trim();
  if (!url || !anonKey) {
    throw new Error('Supabase URL と Anon Key を正しく入力してください。');
  }
  const ok = safeStorageSet(SUPABASE_CONFIG_KEY, JSON.stringify({ url, anonKey }));
  if (!ok) {
    throw new Error('設定の保存に失敗しました（ブラウザ保存領域を確認してください）。');
  }
  cachedClient = null;
  cachedKey = '';
  return { url, anonKey, source: 'runtime' };
}

export function clearRuntimeConfig() {
  safeStorageRemove(SUPABASE_CONFIG_KEY);
  cachedClient = null;
  cachedKey = '';
}

export function getSupabaseClient() {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  const sig = `${cfg.url}|${cfg.anonKey}`;
  if (cachedClient && cachedKey === sig) return cachedClient;
  cachedClient = createClient(cfg.url, cfg.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'fglab_supabase_auth_v1',
    },
  });
  cachedKey = sig;
  return cachedClient;
}

export function loadSyncMeta() {
  const raw = safeStorageGet(SYNC_META_KEY);
  if (!raw) return { lastSyncedAt: null, lastSyncedUserId: null, localUpdatedAt: null, dirty: false };
  try {
    const parsed = JSON.parse(raw);
    return {
      lastSyncedAt: typeof parsed?.lastSyncedAt === 'string' ? parsed.lastSyncedAt : null,
      lastSyncedUserId: typeof parsed?.lastSyncedUserId === 'string' ? parsed.lastSyncedUserId : null,
      localUpdatedAt: typeof parsed?.localUpdatedAt === 'string' ? parsed.localUpdatedAt : null,
      dirty: Boolean(parsed?.dirty),
    };
  } catch {
    return { lastSyncedAt: null, lastSyncedUserId: null, localUpdatedAt: null, dirty: false };
  }
}

export function saveSyncMeta(meta) {
  return safeStorageSet(SYNC_META_KEY, JSON.stringify(meta));
}

export function markLocalDirty(nowIso = new Date().toISOString()) {
  const meta = loadSyncMeta();
  meta.localUpdatedAt = nowIso;
  meta.dirty = true;
  saveSyncMeta(meta);
  return meta;
}

export function markSynced(userId, updatedAtIso) {
  const meta = {
    lastSyncedAt: updatedAtIso,
    lastSyncedUserId: userId || null,
    localUpdatedAt: updatedAtIso,
    dirty: false,
  };
  saveSyncMeta(meta);
  return meta;
}

export function clearSyncMeta() {
  safeStorageRemove(SYNC_META_KEY);
}

/**
 * Extract only the synced app state fields (never transient UI state).
 */
export function buildRemotePayload(state) {
  return {
    settings: state.settings,
    combos: state.combos,
    neutrals: state.neutrals,
    matchups: state.matchups,
  };
}

function toMs(iso) {
  if (!iso || typeof iso !== 'string') return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * Decide sync action from local metadata and fetched remote row.
 * Returns one of: 'push' | 'pull' | 'conflict' | 'noop'.
 */
export function decideSyncAction({
  meta,
  remoteUpdatedAt,
  hasRemoteRow,
  userId,
  forceLoginCheck = false,
}) {
  if (!hasRemoteRow) return 'push';

  const remoteMs = toMs(remoteUpdatedAt);
  const lastSyncedMs = toMs(meta?.lastSyncedAt);
  const localUpdatedMs = toMs(meta?.localUpdatedAt);
  const isDifferentUser = Boolean(meta?.lastSyncedUserId && userId && meta.lastSyncedUserId !== userId);
  const isFirstSyncForDevice = !meta?.lastSyncedUserId;

  // On first login (or switching account) when local also has edits, ask the user
  // before silently overwriting either side.
  if (forceLoginCheck && (isFirstSyncForDevice || isDifferentUser)) {
    return 'conflict';
  }

  const remoteNewerThanLastSync = remoteMs > lastSyncedMs;
  const localDirty = Boolean(meta?.dirty);

  if (localDirty && remoteNewerThanLastSync) {
    return localUpdatedMs >= remoteMs ? 'conflict' : 'conflict';
  }
  if (localDirty && !remoteNewerThanLastSync) return 'push';
  if (!localDirty && remoteNewerThanLastSync) return 'pull';
  return 'noop';
}

export async function getCurrentSession() {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  return data?.session || null;
}

export async function signInWithEmailPassword(email, password) {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase が未設定です。');
  const { data, error } = await client.auth.signInWithPassword({
    email: String(email || '').trim(),
    password: String(password || ''),
  });
  if (error) throw error;
  return data;
}

export async function signUpWithEmailPassword(email, password) {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase が未設定です。');
  const { data, error } = await client.auth.signUp({
    email: String(email || '').trim(),
    password: String(password || ''),
  });
  if (error) throw error;
  return data;
}

export async function signOutAccount() {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.auth.signOut();
  if (error) throw error;
}

export async function fetchRemoteState(userId) {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase が未設定です。');
  const { data, error } = await client
    .from(SUPABASE_TABLE)
    .select('payload, updated_at')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return { exists: false, state: null, updatedAt: null };
  const normalized = normalizeState(data.payload);
  return {
    exists: true,
    state: normalized,
    updatedAt: typeof data.updated_at === 'string' ? data.updated_at : new Date().toISOString(),
  };
}

export async function pushRemoteState(userId, state) {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase が未設定です。');
  const updatedAt = new Date().toISOString();
  const payload = buildRemotePayload(state);
  const { error } = await client
    .from(SUPABASE_TABLE)
    .upsert(
      {
        user_id: userId,
        payload,
        updated_at: updatedAt,
      },
      { onConflict: 'user_id' }
    );
  if (error) throw error;
  return updatedAt;
}

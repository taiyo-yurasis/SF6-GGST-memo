import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeSupabaseUrl,
  buildRemotePayload,
  decideSyncAction,
} from '../src/services/supabaseSync.js';

test('normalizeSupabaseUrl trims trailing slashes and rejects invalid schemes', () => {
  assert.equal(normalizeSupabaseUrl('https://abc.supabase.co///'), 'https://abc.supabase.co');
  assert.equal(normalizeSupabaseUrl('  https://abc.supabase.co  '), 'https://abc.supabase.co');
  assert.equal(normalizeSupabaseUrl('javascript:alert(1)'), '');
  assert.equal(normalizeSupabaseUrl('not-a-url'), '');
  assert.equal(normalizeSupabaseUrl(''), '');
});

test('buildRemotePayload extracts only synced state collections', () => {
  const payload = buildRemotePayload({
    settings: { game: 'SF6' },
    combos: [{ id: 'c1' }],
    neutrals: [{ id: 'n1' }],
    matchups: [{ id: 'm1' }],
    extraTransientField: 'should-not-sync',
  });
  assert.deepEqual(Object.keys(payload).sort(), ['combos', 'matchups', 'neutrals', 'settings']);
  assert.equal(payload.combos.length, 1);
});

test('decideSyncAction pushes when remote row does not exist', () => {
  assert.equal(
    decideSyncAction({
      meta: { lastSyncedAt: null, lastSyncedUserId: null, localUpdatedAt: null, dirty: false },
      remoteUpdatedAt: null,
      hasRemoteRow: false,
      userId: 'u1',
      forceLoginCheck: true,
    }),
    'push'
  );
});

test('decideSyncAction returns conflict on first login when remote row exists', () => {
  assert.equal(
    decideSyncAction({
      meta: { lastSyncedAt: null, lastSyncedUserId: null, localUpdatedAt: null, dirty: false },
      remoteUpdatedAt: '2026-12-30T10:00:00.000Z',
      hasRemoteRow: true,
      userId: 'u1',
      forceLoginCheck: true,
    }),
    'conflict'
  );
});

test('decideSyncAction pulls when remote is newer and local is clean', () => {
  assert.equal(
    decideSyncAction({
      meta: {
        lastSyncedAt: '2026-12-30T10:00:00.000Z',
        lastSyncedUserId: 'u1',
        localUpdatedAt: '2026-12-30T10:00:00.000Z',
        dirty: false,
      },
      remoteUpdatedAt: '2026-12-30T11:00:00.000Z',
      hasRemoteRow: true,
      userId: 'u1',
    }),
    'pull'
  );
});

test('decideSyncAction pushes when local is dirty and remote has not changed', () => {
  assert.equal(
    decideSyncAction({
      meta: {
        lastSyncedAt: '2026-12-30T10:00:00.000Z',
        lastSyncedUserId: 'u1',
        localUpdatedAt: '2026-12-30T10:30:00.000Z',
        dirty: true,
      },
      remoteUpdatedAt: '2026-12-30T10:00:00.000Z',
      hasRemoteRow: true,
      userId: 'u1',
    }),
    'push'
  );
});

test('decideSyncAction returns conflict when both local and remote changed', () => {
  assert.equal(
    decideSyncAction({
      meta: {
        lastSyncedAt: '2026-12-30T10:00:00.000Z',
        lastSyncedUserId: 'u1',
        localUpdatedAt: '2026-12-30T10:30:00.000Z',
        dirty: true,
      },
      remoteUpdatedAt: '2026-12-30T11:00:00.000Z',
      hasRemoteRow: true,
      userId: 'u1',
    }),
    'conflict'
  );
});

test('decideSyncAction returns noop when already in sync', () => {
  assert.equal(
    decideSyncAction({
      meta: {
        lastSyncedAt: '2026-12-30T10:00:00.000Z',
        lastSyncedUserId: 'u1',
        localUpdatedAt: '2026-12-30T10:00:00.000Z',
        dirty: false,
      },
      remoteUpdatedAt: '2026-12-30T10:00:00.000Z',
      hasRemoteRow: true,
      userId: 'u1',
    }),
    'noop'
  );
});

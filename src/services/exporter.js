// JSON Backup Export / Import helpers

import { normalizeState } from './stateData.js';

export const BACKUP_APP_NAME = 'FG Lab';
export const BACKUP_SCHEMA_VERSION = 1;
export const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024; // 10MB

export function downloadJsonFile(filename, dataObj) {
  const blob = new Blob([JSON.stringify(dataObj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function createBackupPayload(state) {
  return {
    app: BACKUP_APP_NAME,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    settings: state.settings,
    combos: state.combos,
    neutrals: state.neutrals,
    matchups: state.matchups,
  };
}

/**
 * Validate + normalize a backup payload. Throws with a Japanese message on
 * any structural problem; on success returns a fully normalized state plus
 * the export timestamp, so callers can show a confirmation before applying.
 */
export function parseBackupPayload(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('バックアップJSONの形式が不正です。');
  }
  if (parsed.app !== BACKUP_APP_NAME) {
    throw new Error('FG Lab のバックアップJSONではありません。');
  }
  if (typeof parsed.schemaVersion !== 'number' || !Number.isFinite(parsed.schemaVersion)) {
    throw new Error('バックアップの schemaVersion が確認できません。');
  }
  if (parsed.schemaVersion > BACKUP_SCHEMA_VERSION) {
    throw new Error(
      `このバックアップは新しいバージョン（schemaVersion ${parsed.schemaVersion}）で作成されています。アプリを更新してから取り込んでください。`
    );
  }
  if (!Array.isArray(parsed.combos) || !Array.isArray(parsed.neutrals) || !Array.isArray(parsed.matchups)) {
    throw new Error('combos / neutrals / matchups が含まれていません。');
  }
  const state = normalizeState(parsed);
  return {
    ...state,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : null,
  };
}

export function readFileAsJson(file) {
  return new Promise((resolve, reject) => {
    if (file && typeof file.size === 'number' && file.size > MAX_IMPORT_FILE_BYTES) {
      reject(new Error('ファイルが大きすぎます（上限10MB）。'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        resolve(JSON.parse(String(reader.result)));
      } catch {
        reject(new Error('JSONの解析に失敗しました。ファイル形式を確認してください。'));
      }
    };
    reader.onerror = () => reject(new Error('ファイルの読み込みに失敗しました。'));
    reader.readAsText(file, 'utf-8');
  });
}

// JSON Backup Export / Import helpers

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
    app: 'FG Lab',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    settings: state.settings,
    combos: state.combos,
    neutrals: state.neutrals,
    matchups: state.matchups,
  };
}

export function parseBackupPayload(parsed) {
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('バックアップJSONの形式が不正です。');
  }
  if (!Array.isArray(parsed.combos) || !Array.isArray(parsed.neutrals) || !Array.isArray(parsed.matchups)) {
    throw new Error('combos / neutrals / matchups が含まれていません。');
  }
  return {
    settings: parsed.settings || null,
    combos: parsed.combos,
    neutrals: parsed.neutrals,
    matchups: parsed.matchups,
  };
}

export function readFileAsJson(file) {
  return new Promise((resolve, reject) => {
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

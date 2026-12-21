// Shared display preferences, but separate demo transactions for each login.
// Real inventory is never persisted in browser storage.
export function storageKeys(id: string) {
  const prefix = id === "synthetic" ? "flocktow_stage1" : `flocktow_stage2_${id}`;
  return {
    theme: "flocktow_theme", period: "flocktow_period",
    dates: `${prefix}_dates`, demo: `${prefix}_demo_data`, campaigns: `${prefix}_campaigns`,
  };
}

export function stored(key: string) {
  try { return localStorage.getItem(key); }
  catch { return null; }
}

export function parseStored(raw: string | null): unknown {
  try { return raw === null ? null : JSON.parse(raw); }
  catch { return null; }
}

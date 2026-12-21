export const keys = {
  theme: "flocktow_theme",
  period: "flocktow_period",
  dates: "flocktow_stage1_dates",
  demo: "flocktow_stage1_demo_data",
  campaigns: "flocktow_stage1_campaigns",
} as const;

export function stored(key: string) {
  try { return localStorage.getItem(key); }
  catch { return null; }
}

export function parseStored(raw: string | null): unknown {
  try { return raw === null ? null : JSON.parse(raw); }
  catch { return null; }
}

import { appearance, menus, primaryActionLabels, type Menu } from "@/lib/navigation";
import { themeKey } from "@/lib/storage";

const actions = {
  dashboard: "nav", penjualan: "openOrder", operasional: "openExpense", investasi: "openAsset",
  stok: "openProduct", keuangan: "exportCash", absensi: "openHost",
} satisfies Record<Menu, string>;

// Only adapt the fingerprinted reference's generated chrome. Its handlers,
// storage and business UI continue to run in the isolated HTML response.
export function previewControls(script: string, demo: boolean, importPreview: boolean) {
  const buttons = Object.entries(actions).map(([menu, action]) => {
    const label = importPreview && menu === "penjualan"
      ? "Kembali ke Penjualan Supabase" : primaryActionLabels[menu as Menu];
    return [menu, [label, action, menu === "dashboard" ? "penjualan" : ""]];
  });
  const demoSettings = demo
    ? `<div class="dropwrap"><button type="button" class="iconbtn" data-action="settings" aria-label="${appearance.demo.label}" aria-expanded="\${appState.drop==='settings'}">\${icon('settings',18)}</button>\${appState.drop==='settings'?\`<div class="dropdown"><h3>${appearance.demo.label}</h3><div class="drop-row"><button class="btn danger" data-action="resetData">${appearance.demo.reset}</button><p class="tiny muted" style="margin-top:6px">Hanya mereset data demo lokal.</p></div></div>\`:''}</div>`
    : "";
  const theme = `<button type="button" class="iconbtn" data-action="theme" aria-label="\${themeAction.label}" title="\${themeAction.label}">\${icon(themeAction.icon,18)}</button>`;

  return script
    .replace(/const THEME='[^']+'/u, `const THEME=${JSON.stringify(themeKey)}`)
    .replace(/const NAV=\[.*?\];/u, `const NAV=${JSON.stringify(menus)};`)
    .replace(/<button class="iconbtn" data-action="settings" aria-label="Pengaturan">.*?<\/button>/u, "")
    .replace(/<div class="dropwrap"><button class="iconbtn" data-action="settings" aria-label="Pengaturan tampilan">.*?(?=\$\{topPrimary\(\)\})/u,
      () => theme + demoSettings)
    .replace("const appHtml=", `const themeChoices=${JSON.stringify(appearance)};\n const themeAction=appState.theme==='dark'?themeChoices.light:themeChoices.dark;\n const appHtml=`)
    .replace(/let x=\{dashboard:.*?\}\[appState\.page\]/u,
      `let x=${JSON.stringify(Object.fromEntries(buttons))}[appState.page]`)
    .replace("x[1]==='nav'?'arrow-right':'plus'", "x[1]==='nav'?'arrow-right':x[1]==='exportCash'?'download':'plus'")
    .replace(/\$\{pageButton\('[^']+','(?:openOrder|openExpense|openAsset|openProduct|openHost)'\)\}/gu, "")
    .replace(/<button class="btn" data-action="exportCash">.*?<\/button>/u, "")
    .replace("appState.drop='';return render();case'resetData':if(confirm(",
      `appState.drop='';render();document.querySelector('[data-action="theme"]').focus({preventScroll:true});return;case'resetData':if(${demo}&&confirm(`)
    .replace("appState.drop=appState.drop===a?'':a;return render();",
      `appState.drop=appState.drop===a?'':a;render();document.querySelector('[data-action="'+a+'"]')?.focus({preventScroll:true});return;`);
}

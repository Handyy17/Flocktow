import symbols from "../../lib/branding/material-symbols.json";
import { menus } from "../../lib/navigation";

// Only adapt the presentation of the two fingerprinted HTML sources in memory.
// Keep the chart, navigation handlers, forms and business data intact.
export function brandPreview(script: string) {
  const start = script.indexOf("const ICONS={");
  const end = script.indexOf("const esc=", start);
  if (start < 0 || end < 0) throw Error("Definisi ikon HTML acuan telah berubah.");
  const nav = Object.fromEntries(menus.map(([slug, , name]) => [slug, name]));
  const icons = `const ICONS=${JSON.stringify(symbols)}, navIcons=${JSON.stringify(nav)};
    const icon=(key,n=17)=>'<svg width="'+n+'" height="'+n+'" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="'+(ICONS[key]||ICONS.info)+'"/></svg>';
  `;
  return (script.slice(0, start) + icons + script.slice(end))
    .replace("icon(ic,18)", "icon(navIcons[slug],18)")
    .replace("${icon('chart-no-axes-combined',21)}", "")
    .replace(/(aria-label="Logout">)<svg [^]*?<\/svg>/, '$1${icon(\'logout\')}')
    .replace("icon(ico,16)", "icon(title==='Total Transaksi'?'shopping-bag':title==='Laba Bersih'?'paid':ico,16)")
    .replaceAll("'landmark'", "'pie-chart'")
    .replace("icon('clock',14)", "icon('history',14)")
    .replace("icon('clock',21)", "icon('history',21)")
    .replace("icon('activity',15)", "icon('refresh-cw',15)");
}

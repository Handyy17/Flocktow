import { appearance, menus, primaryActionLabels, type Menu } from "@/lib/navigation";
import { themeKey } from "@/lib/storage";

const actions = {
  dashboard: "nav", penjualan: "openOrder", operasional: "openExpense", investasi: "openAsset",
  stok: "openProduct", keuangan: "exportCash", absensi: "openHost",
} satisfies Record<Menu, string>;

// Adapt labels and controls only after branding. Keep identifiers, file
// headers and storage keys from the fingerprinted source intact.
export function previewControls(script: string, demo: boolean, importPreview: boolean) {
  const buttons = Object.entries(actions).map(([menu, action]) => {
    const label = importPreview && menu === "penjualan"
      ? "Kembali ke Penjualan" : primaryActionLabels[menu as Menu];
    return [menu, [label, action, menu === "dashboard" ? "penjualan" : ""]];
  });
  const demoSettings = demo
    ? `<div class="dropwrap"><button type="button" class="iconbtn" data-action="settings" aria-label="${appearance.demo.label}" aria-expanded="\${appState.drop==='settings'}">\${icon('settings',18)}</button>\${appState.drop==='settings'?\`<div class="dropdown"><h3>${appearance.demo.label}</h3><div class="drop-row"><button class="btn danger" data-action="resetData">${appearance.demo.reset}</button><p class="tiny muted" style="margin-top:6px">Hanya berlaku di browser ini.</p></div></div>\`:''}</div>`
    : "";
  const theme = `<button type="button" class="iconbtn" data-action="theme" aria-label="\${themeAction.label}" title="\${themeAction.label}">\${icon(themeAction.icon,18)}</button>`;

  return script
    .replace('>Workspace</div>', '>Menu utama</div>')
    .replace('title="Logout" aria-label="Logout"', 'title="Keluar" aria-label="Keluar"')
    .replace(/Prototipe absensi memakai localStorage.*?jejak audit lokal\./,
      "Contoh absensi ini memakai waktu perangkat. Catatan dan riwayat koreksi hanya tersimpan di browser ini.")
    .replace("Semua perubahan disimpan ke audit trail lokal.", "Riwayat perubahan hanya tersimpan di browser ini.")
    .replace("Koreksi dan audit trail tersimpan.", "Koreksi dan riwayat perubahan tersimpan.")
    .replace("Bukti Pembayaran (preview lokal)", "Bukti Pembayaran (pratinjau saja)")
    .replace("Preview lokal:", "Pratinjau:")
    .replace("Preview bukti pembayaran", "Pratinjau bukti pembayaran")
    .replace("Lampiran hanya ditampilkan di perangkat; tidak diunggah ke server.", "Lampiran hanya terlihat di perangkat ini dan tidak ikut tersimpan.")
    .replace("Data tersimpan di browser akun ini bersama transaksi yang ada, termasuk data demo.",
      "Ini pratinjau. Perubahan hanya tersimpan di browser ini. Transaksi dan stok bisnis Anda tetap sama.")
    .replace("Gunakan file CSV UTF-8", "Di pratinjau ini, impor hanya mengubah penjualan dan stok contoh. Gunakan file CSV UTF-8")
    .replace("Mapping Kolom", "Cocokkan kolom")
    .replace("Preview (5 baris pertama)", "Pratinjau (5 baris pertama)")
    .replace("order valid /", "pesanan sesuai dari")
    .replace("Tidak ditemukan error validasi.", "Data siap diimpor.")
    .replace("Periksa mapping dan error validasi terlebih dahulu.", "Periksa kolom dan baris yang ditandai.")
    .replace("Direktori XLSX rusak.", "File Excel rusak. Unduh ulang laporan.")
    .replace("Kompresi XLSX belum didukung.", "Simpan ulang laporan sebagai XLSX di Excel.")
    .replaceAll("Data dummy", "Data contoh").replace("file dummy", "file contoh")
    .replace("Workbook terlalu besar setelah dibuka. Perkecil periode ekspor.", "File Excel terlalu besar. Unduh laporan dengan periode yang lebih pendek.")
    .replace("'Bagian workbook tidak ditemukan: '+path", "'File Excel tidak lengkap. Unduh ulang laporan.'")
    .replace(/Deklarasi XML tidak didukung\.|Isi XML tidak valid\./g, "File Excel tidak dapat dibaca. Unduh ulang laporan.")
    .replace("Penyimpanan lokal penuh atau dinonaktifkan.", "Perubahan belum tersimpan. Periksa ruang penyimpanan dan izin browser Anda.")
    .replace("Reset seluruh data demo? Semua perubahan tersimpan di browser ini akan hilang.",
      "Pulihkan data contoh awal? Semua perubahan pada data contoh di browser ini akan hilang.")
    .replace("Seluruh data demo dipulihkan.", "Data contoh sudah dipulihkan.")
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

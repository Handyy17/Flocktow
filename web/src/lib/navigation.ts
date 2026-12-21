export const menus = [
  ["dashboard", "Dashboard", "layout-dashboard"],
  ["penjualan", "Penjualan", "shopping-bag"],
  ["operasional", "Operasional", "receipt"],
  ["investasi", "Investasi & Aset", "landmark"],
  ["stok", "Data Stok", "package"],
  ["keuangan", "Pemasukan & Pengeluaran", "chart-no-axes-combined"],
  ["absensi", "Absensi Host", "calendar-check"],
] as const;

export type Menu = (typeof menus)[number][0];

export function menuFrom(value: string | undefined) {
  const slug = value?.replace(/^#/, "").split("?")[0];
  return menus.find(([id]) => id === slug)?.[0];
}

export function navigate(menu: Menu, filters: Record<string, string> = {}) {
  const query = new URLSearchParams(filters).toString();
  // The six legacy destinations are HTML responses, not RSC pages yet.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign(`/${menu}${query ? `?${query}` : ""}`);
}

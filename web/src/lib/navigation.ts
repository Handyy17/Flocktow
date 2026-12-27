export const menus = [
  ["dashboard", "Dashboard", "layout-dashboard"],
  ["penjualan", "Penjualan", "shopping-cart"],
  ["operasional", "Operasional", "work"],
  ["investasi", "Investasi & Aset", "pie-chart"],
  ["stok", "Data Stok", "inventory"],
  ["keuangan", "Pemasukan & Pengeluaran", "wallet"],
  ["absensi", "Absensi Host", "calendar-check"],
] as const;

export type Menu = (typeof menus)[number][0];

// Primary actions appear once in the topbar. The HTML preview uses the same
// labels, with its own local handlers until the remaining modules move to React.
export const primaryActionLabels = {
  dashboard: "Lihat Penjualan",
  penjualan: "Tambah Penjualan",
  operasional: "Tambah Pengeluaran",
  investasi: "Tambah Aset",
  stok: "Tambah Produk",
  keuangan: "Ekspor Mutasi",
  absensi: "Kelola Host",
} satisfies Record<Menu, string>;

export const appearance = {
  light: { label: "Aktifkan tema terang", icon: "sun" },
  dark: { label: "Aktifkan tema gelap", icon: "moon" },
  demo: { label: "Pengaturan data contoh", reset: "Pulihkan Data Contoh" },
} as const;

export function menuFrom(value: string | undefined) {
  const slug = value?.replace(/^#/, "").split("?")[0];
  return menus.find(([id]) => id === slug)?.[0];
}

export function navigate(menu: Menu, filters: Record<string, string> = {}) {
  const query = new URLSearchParams(filters).toString();
  // Unmigrated destinations are still HTML responses.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign(`/${menu}${query ? `?${query}` : ""}`);
}

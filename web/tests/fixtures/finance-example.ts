export const financeSale = {
  id: "40000000-0000-4000-8000-000000000099", number: "ORD-FIXTURE", source: "manual", version: 1,
  date: "2026-11-19", customer: "Pelanggan uji", platform: "Offline", state: "Selesai", shipStatus: "Belum Dikirim",
  payStatus: "Lunas", method: "Transfer Bank", discount: 0, fee: 0, notes: "", item_count: 1,
  items: [{
    lineId: "50000000-0000-4000-8000-000000000099", productId: "30000000-0000-4000-8000-000000000099", position: 1,
    sku: "OWNER-001", name: "Produk bisnis uji", variant: "", qty: 1, price: 50000, expectedCost: 25000,
  }],
} as const;

import { adPlatforms, platforms, type Campaign, type DashboardData, type Order } from "./model";

const pad = (n: number) => String(n).padStart(2, "0");
const names = [
  "Basic Tee", "Oversized Tee", "Hoodie Urban", "Zip Jacket", "Crewneck Classic",
  "Cargo Pants", "Denim Regular", "Canvas Tote", "Bucket Hat", "Lanyard", "Longsleeve",
  "Jogger Pants", "Windbreaker", "Baseball Cap", "Knit Vest", "Flannel Shirt", "Sling Bag", "Polo Shirt",
];
const categories = [
  "T-Shirt", "T-Shirt", "Outerwear", "Outerwear", "Outerwear", "Pants", "Pants",
  "Accessories", "Accessories", "Accessories", "T-Shirt", "Pants", "Outerwear",
  "Accessories", "Outerwear", "Outerwear", "Accessories", "T-Shirt",
];
const expenseTypes = ["Marketing/Endorsement", "Gaji Karyawan", "Listrik/Utility", "Ongkir", "Packing", "WiFi", "Lainnya"];

// Synthetic September–November 2026 fixture from index.html:demoData.
// Only the fields used for the dashboard are sent to the browser.
export function demoData(): DashboardData {
  const products = names.map((name, i) => {
    const cost = 32_000 + (i % 7) * 13_000;
    const size = ["M", "L", "XL", "All Size"][i % 4];
    const color = ["Hitam", "Putih", "Sage", "Navy", "Abu-abu", "Olive", "Cokelat"][i % 7];
    return {
      id: `PRD-${pad(i + 1)}`, sku: `FLK-${1001 + i}`, barcode: `8997700${100000 + i}`,
      name, category: categories[i], location: ["Gudang A", "Etalase", "Gudang B"][i % 3],
      variant: `${size} / ${color}`, active: true, stock: 150 + (i * 17) % 70, minimum: 10,
      cost, price: Math.round(cost * (1.65 + i % 4 * 0.12) / 1000) * 1000,
    };
  });
  const orders: Order[] = [];
  const movements: DashboardData["movements"] = [];
  for (let m = 8; m <= 10; m++) {
    for (let i = 0; i < 26; i++) {
      const day = 1 + (i * 7 + (m * 7 + i * 11) % 10) % 28;
      const date = `2026-${pad(m + 1)}-${pad(day)}`;
      const first = products[(i * 3 + m * 5) % products.length];
      const second = products[(i * 5 + m * 3 + 7) % products.length];
      const state = i === 3 && m === 9 ? "Batal" : "Selesai";
      function item(product: typeof first, qty: number) {
        if (state !== "Batal") {
          product.stock -= qty;
          movements.push({ productId: product.id, delta: -qty, timestamp: `${date}T10:00:00+07:00`, type: "Penjualan" });
        }
        const { id: productId, sku, name, price, cost } = product;
        return { productId, sku, name, qty, price, cost };
      }
      const items = [item(first, 1 + i % 3)];
      if (i % 4 === 0 && first !== second) items.push(item(second, 1 + i % 2));
      orders.push({
        id: `FLK-26${pad(m + 1)}-${String(i + 1).padStart(3, "0")}`,
        date, platform: platforms[(i + m) % 5], items, state,
        discount: i % 6 === 0 ? 10_000 : 0, fee: i % 5 === 4 ? 0 : 5000 + i % 3 * 2000,
        shipStatus: i % 5 === 0 ? "Belum Dikirim" : "Dikirim",
      });
    }
  }
  [0, 2, 5, 8].forEach((stock, i) => {
    const product = products[i * 3];
    movements.push({ productId: product.id, delta: stock - product.stock,
      timestamp: "2026-11-30T17:00:00+07:00", type: "Penyesuaian Demo" });
    product.stock = stock;
  });

  const { expenses, campaigns } = marketingExamples();
  const attendance = Array.from({ length: 40 }, (_, i) => {
    const day = 2 + 3 * Math.floor(i / 5);
    const date = `2026-11-${pad(day)}`;
    const hour = ["09", "13", "16", "19", "10"][i % 5];
    return { date, shiftStart: `${hour}:00`, checkIn: `${date}T${hour}:${pad((day + i % 5) % 3 * 7)}:00+07:00` };
  });
  const assets = [
    ["2026-04-05", 1850000, 150000, 3], ["2026-05-08", 12500000, 1000000, 4],
    ["2026-06-12", 4200000, 200000, 5], ["2026-07-17", 7800000, 800000, 4],
    ["2026-08-03", 2850000, 250000, 5], ["2026-09-09", 16000000, 2000000, 8],
    ["2026-10-14", 2200000, 100000, 3],
  ] as const;
  return { products, orders, expenses, campaigns, attendance, movements,
    assets: assets.map(([date, cost, residual, life]) => ({ date, cost, residual, life })) };
}

function marketingExamples() {
  const expenses = Array.from({ length: 30 }, (_, i) => ({
    id: `EXP-${String(i + 1).padStart(3, "0")}`,
    date: `2026-${pad(9 + Math.floor(i / 10))}-${pad(2 + (i * 3) % 26)}`,
    category: expenseTypes[i % 7], amount: 350_000 + i % 6 * 175_000,
  }));
  const campaigns = [
    "Flocktow New Arrival", "Weekend Flash Sale", "Promo Akhir Bulan", "Flocktow Essentials",
    "Live Shopping Boost", "Retargeting Keranjang", "Bulan Gajian", "Brand Awareness",
  ].map((name, i): Campaign => {
    const month = `2026-${pad(9 + Math.floor(i / 3))}`;
    return {
      id: `CMP-${pad(i + 1)}`, name, platform: adPlatforms[i % 4], start: `${month}-01`, end: `${month}-28`,
      status: i % 4 === 0 ? "Selesai" : "Aktif", spend: 450_000 + i * 85_000, clicks: 900 + i * 180,
      conversions: 27 + i * 6, attributedRevenue: 1_800_000 + i * 620_000,
      expenseId: expenses.find(e => e.category === expenseTypes[0] && e.date.startsWith(month))?.id ?? "",
    };
  });
  return { campaigns, expenses };
}

// On Owner pages only the campaign editor needs synthetic expense references.
export function marketingOnly(): DashboardData {
  const { campaigns, expenses } = marketingExamples();
  return { campaigns, expenses: expenses.filter(e => e.category === expenseTypes[0]),
    products: [], orders: [], movements: [], assets: [], attendance: [] };
}

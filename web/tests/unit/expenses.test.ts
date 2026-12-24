import { describe, expect, it } from "vitest";
import { expenseCommand, expenseInput, expenseRow, expensesCsv, expenseSummary, filterExpenses } from "../../src/features/expenses/model";
import { getRange } from "../../src/features/dashboard/model";
import { expenseExamples } from "../fixtures/expense-examples";

const input = { date: "2026-12-19", category: "Packing", description: "  Kemasan  ", amount: 100.25, status: "Belum Dibayar", method: "Tunai" };
describe("Operasional: beban, pembayaran dan sumber", () => {
  it("tagihan masuk beban sejak tanggal pengeluaran, hanya lunas masuk kas", () => {
    const rows = [{ ...expenseExamples[0], amount: 0.1, status: "Lunas" as const },
      { ...expenseExamples[1], amount: 0.2, status: "Belum Dibayar" as const }];
    expect(expenseSummary(rows)).toMatchObject({ total: 0.3, paid: 0.1, unpaid: 0.2, count: 2 });
  });
  it("periode terakhir berasal dari bisnis, filter inklusif dan ringkasan mengikuti sumber", () => {
    const range = getRange({ orders: [], expenses: expenseExamples }, "latest", "2026-12-19", ["2026-01-01", "2026-01-31"]);
    expect(range).toEqual(["2026-11-01", "2026-11-30"]);
    const all = filterExpenses(expenseExamples, range);
    expect(expenseSummary(all)).toMatchObject({ total: 8575000, paid: 7700000, unpaid: 875000, count: 10 });
    expect(filterExpenses(all, range, { expCat: "Gaji Karyawan", expSearch: "HONOR", expStatus: "Lunas" })).toHaveLength(2);
    expect(filterExpenses(all, ["2026-11-05", "2026-11-05"])).toHaveLength(1);
  });
  it("menolak nominal negatif/nol, presisi lebih dari dua desimal dan tanggal tidak sah", () => {
    expect(expenseInput.parse(input).description).toBe("Kemasan");
    for (const amount of [0, -1, 0.001, Infinity, NaN, 1e12 + 1]) expect(expenseInput.safeParse({ ...input, amount }).success).toBe(false);
    for (const date of ["2026-02-29", "0000-01-01", "2026-13-01", "19/12/2026"]) expect(expenseInput.safeParse({ ...input, date }).success).toBe(false);
    expect(expenseInput.safeParse({ ...input, date: "2024-02-29" }).success).toBe(true);
  });
  it("tidak menerima sumber impor, versi kosong, bisnis dari payload, atau metode saldo iklan untuk tulis manual", () => {
    const command = { kind: "create", request: expenseExamples[0].recordId, expense: input };
    expect(expenseCommand.safeParse(command).success).toBe(true);
    expect(expenseCommand.safeParse({ ...command, business_id: "other" }).success).toBe(false);
    expect(expenseCommand.safeParse({ ...command, expense: { ...input, source: "marketplace" } }).success).toBe(false);
    expect(expenseCommand.safeParse({ ...command, expense: { ...input, method: "Saldo iklan" } }).success).toBe(false);
    expect(expenseCommand.safeParse({ kind: "delete", id: command.request, version: 0 }).success).toBe(false);
  });
  it("membaca iklan nol dan multi-toko tanpa menggabungkan referensi; status impor harus konsisten", () => {
    const ad = { ...expenseExamples[0], id: `marketplace:${expenseExamples[0].recordId}`, source: "marketplace", category: "Marketing/Endorsement",
      status: "Lunas", method: "Saldo iklan", amount: 0, platform: "Shopee", store: expenseExamples[2].recordId };
    expect(expenseRow.safeParse(ad).success).toBe(true);
    expect(expenseRow.safeParse({ ...ad, status: "Belum Dibayar" }).success).toBe(false);
    expect(expenseRow.safeParse({ ...ad, store: null }).success).toBe(false);
    const rows = [expenseRow.parse({ ...ad, amount: 100 }), expenseRow.parse({ ...ad, id: `marketplace:${expenseExamples[1].recordId}`,
      recordId: expenseExamples[1].recordId, store: expenseExamples[3].recordId, amount: 200 })];
    expect(expenseSummary(rows).total).toBe(300);
  });
  it("CSV berisi seluruh hasil filter, melindungi formula dan karakter kutip", () => {
    const result = expensesCsv([{ ...expenseExamples[0], description: '=HYPERLINK("uji")' }]);
    expect(result).toContain('"\'=HYPERLINK(""uji"")"');
    expect(result).toContain("Referensi");
    expect(result.split("\r\n")).toHaveLength(2);
  });
  it("menolak total yang melampaui presisi frontend", () => {
    expect(() => expenseSummary(Array.from({ length: 100 }, () => ({ ...expenseExamples[0], amount: 1e12 })))).toThrow("batas");
  });
});

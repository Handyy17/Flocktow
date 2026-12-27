import { Detail, Dialog } from "@/components/dialog";
import { Button } from "@/components/ui/button";
import { dateFmt, number } from "@/lib/format";
import { navigate } from "@/lib/navigation";
import type { Range } from "./model";
import type { dashboardMetrics } from "./report";

const currency = (cents: number) => `Rp${number(cents / 100)}`;
const deduction = (cents: number) => `${cents < 0 ? "+" : "−"} ${currency(Math.abs(cents))}`;

export function Reconciliation({ range, profit, cash, close }: ReturnType<typeof dashboardMetrics>["reconciliation"] & {
  range: Range; close: () => void;
}) {
  return <Dialog drawer title="Rekonsiliasi Laba dan Kas" close={close}>
    <p className="muted">{`${dateFmt(range[0])} – ${dateFmt(range[1])}`}</p>
    <h3 className="sectiontitle">Laba sebelum pajak</h3>
    <Detail label="Revenue">{currency(profit.revenue)}</Detail>
    <Detail label="HPP">{deduction(profit.hpp)}</Detail>
    <Detail label="Profit Kotor">{currency(profit.gross)}</Detail>
    <Detail label="Biaya Platform">{deduction(profit.fee)}</Detail>
    <Detail label="Operasional">{deduction(profit.expenses)}</Detail>
    <Detail label="Depresiasi">{deduction(profit.depreciation)}</Detail>
    <Detail label="Laba Bersih">{currency(profit.net)}</Detail>
    <h3 className="sectiontitle">Arus kas</h3>
    <Detail label="Saldo Awal">{currency(cash.opening)}</Detail>
    <Detail label="Kas Masuk">{currency(cash.income)}</Detail>
    <Detail label="Kas Keluar">{deduction(cash.out)}</Detail>
    <Detail label="Arus Kas Bersih">{currency(cash.net)}</Detail>
    <Detail label="Saldo Akhir">{currency(cash.ending)}</Detail>
    <p className="note">Omzet mengikuti tanggal pesanan. Kas mengikuti pembayaran, pencairan dan penyesuaian.
      Pembelian aset mengurangi kas sekali. Penyusutan dan tagihan yang belum dibayar mengurangi laba.</p>
    <Button className="my-4" onClick={() => navigate("keuangan")}>Lihat Keuangan</Button>
  </Dialog>;
}

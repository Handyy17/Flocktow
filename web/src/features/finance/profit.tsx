import { LineChart } from "@/components/line-chart";
import { Heading, Kpi } from "@/components/panels";
import { money, percent } from "@/lib/format";
import type { Range } from "../dashboard/model";
import type { Book } from "./book";
import { previousPeriod, profitForRange } from "./report";

const currency = (value: number) => money(value / 100);
const deduction = (value: number) => `${value < 0 ? "+" : "−"} ${currency(Math.abs(value))}`;
const compare = (current: number, previous: number) => previous
  ? `${percent(current - previous, Math.abs(previous))} vs periode lalu` : "Tidak ada basis pembanding";

export function Profit({ book, range, result }: { book: Book; range: Range; result: ReturnType<typeof profitForRange> }) {
  const previous = previousPeriod(range);
  const prior = profitForRange(book, previous.range);
  const { revenue, hpp, gross, fee, expenses, depreciation, burden, net, platform, category, product } = result;
  return <>
    <div className="grid kpis">
      <Kpi title="Revenue" value={currency(revenue)} foot={compare(revenue, prior.revenue)} icon="trending-up" color="lime" />
      <Kpi title="Profit Kotor" value={currency(gross)} foot={`Margin ${percent(gross, revenue)}`} icon="wallet" color="purple" />
      <Kpi title="Total Beban" value={currency(burden)} foot="HPP + fee + operasional + depresiasi" icon="receipt" color="amber" />
      <Kpi title="Laba Bersih" value={currency(net)} foot={`Margin bersih ${percent(net, revenue)}`} icon="paid" color="green" />
    </div>
    <div className="panels">
      <section className="card panel">
        <Heading title="Pendapatan dan Beban" subtitle="Perbandingan perhitungan periode aktif" />
        <LineChart labels={["Periode lalu", "Aktif"]} series={[
          { name: "Revenue", values: [prior.revenue / 100, revenue / 100] },
          { name: "Total Beban", values: [prior.burden / 100, burden / 100] },
        ]} />
      </section>
      <section className="card panel">
        <Heading title="Rincian Profitabilitas" subtitle="Berdasarkan tanggal pesanan · semua sumber" />
        <div className="detail-row"><span>Revenue</span><b>{currency(revenue)}</b></div>
        <div className="detail-row"><span>HPP</span><b>{deduction(hpp)}</b></div>
        <div className="detail-row"><span>Profit Kotor</span><b>{currency(gross)}</b></div>
        <div className="detail-row"><span>Biaya Platform</span><b>{deduction(fee)}</b></div>
        <div className="detail-row"><span>Operasional</span><b>{deduction(expenses)}</b></div>
        <div className="detail-row"><span>Depresiasi</span><b>{deduction(depreciation)}</b></div>
        <div className="detail-row"><strong>Laba Bersih</strong><b style={{ fontSize: 17 }}>{currency(net)}</b></div>
        <p className="tiny muted" style={{ marginTop: 12 }}>Laba sementara sebelum pajak. Untuk pesanan impor, cek kelengkapan penghasilan dan HPP di Penjualan.</p>
      </section>
    </div>
    <section className="card panel">
      <Heading title="Insight Bisnis" subtitle="Dihitung dari data aktif, bukan asumsi statis" />
      <div className="insights" style={{ overflowWrap: "anywhere" }}>
        <div className="insight"><b>Platform Revenue Terbesar</b><p>{platform?.[1]
          ? `${platform[0]} menyumbang ${currency(platform[1])} (${percent(platform[1], revenue)}).` : "Belum ada penjualan untuk dianalisis."}</p></div>
        <div className="insight"><b>Kategori Pengeluaran Terbesar</b><p>{category?.[1]
          ? `${category[0]} dengan ${currency(category[1])}.` : "Belum ada pengeluaran dalam periode ini."}</p></div>
        <div className="insight"><b>Produk Profit Tertinggi</b><p>{product
          ? `${product.name} dengan kontribusi profit ${currency(product.gross)}.` : "Belum ada produk terjual."}</p></div>
        <div className="insight"><b>Perubahan dari Periode Sebelumnya</b>
          <p>{`Revenue: ${compare(revenue, prior.revenue)}. Beban: ${compare(burden, prior.burden)}. Durasi pembanding ${previous.duration} hari.`}</p>
        </div>
      </div>
    </section>
  </>;
}

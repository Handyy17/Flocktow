"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Heading, Kpi } from "@/components/panels";
import { Shell } from "@/components/shell";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { BusinessAlert } from "@/features/auth/business-alert";
import { reportRange } from "@/features/finance/report";
import { ProductDetails } from "@/features/inventory/details";
import { useWorkspace } from "@/components/workspace";
import { notify } from "@/lib/notifications";
import { dateFmt, money, number, percent } from "@/lib/format";
import { navigate } from "@/lib/navigation";
import { TrendChart } from "./chart";
import { Marketing } from "./marketing";
import { platforms, type Aggregation, type DashboardData } from "./model";
import type { DashboardDataSource } from "./queries";
import { Reconciliation } from "./reconciliation";
import { dashboardMetrics, demoMetrics, type DashboardMetrics } from "./report";

const colors = ["var(--accent)", "var(--purple)", "var(--green)", "var(--amber)", "#83b8ff"];

function Shipment({ metrics: { count: total, sent: shipped } }: { metrics: DashboardMetrics }) {
  const groups = [{ status: "Dikirim", count: shipped }, { status: "Belum Dikirim", count: total - shipped }];
  const sent = total ? shipped / total * 100 : 0;
  return (
    <section className="card panel">
      <Heading title="Status Pengiriman" subtitle="Order selesai · pembatalan dan pembayaran dipisah" />
      <div className="donut-wrap">
        <div className="donut" style={{ background: `conic-gradient(var(--accent) 0 ${sent}%,var(--purple) ${sent}% 100%)` }}>
          <div className="donut-center"><b>{total}</b><span>Total pesanan</span></div>
        </div>
        <div className="donut-list">
          {groups.map(({ status, count }, i) => (
            <button key={status} onClick={() => navigate("penjualan", { salesShip: status })}>
              <span><i style={{ background: colors[i], display: "inline-block", width: 8, height: 8, borderRadius: "50%", marginRight: 6 }} />{status}</span>
              <b>{`${count} · ${percent(count, total)}`}</b>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

function PlatformRevenue({ metrics: { byPlatform, rev } }: { metrics: DashboardMetrics }) {
  return (
    <section className="card panel">
      <Heading title="Revenue per Platform" subtitle="Kontribusi omzet berdasarkan kanal transaksi" />
      {platforms.map((platform, i) => {
        const value = byPlatform[i];
        return (
          <button className="bar-button" key={platform} onClick={() => navigate("penjualan", { salesPlatform: platform })}>
            <div className="bar-item">
              <div className="bar-head">
                <b>{platform}</b><span>{`${money(value)} `}<span className="muted">{`(${percent(value, rev)})`}</span></span>
              </div>
              <div className="bar-track">
                <div className="bar-fill" style={{ width: `${rev ? Math.min(100, Math.max(0, 100 * value / rev)) : 0}%`, background: colors[i] }} />
              </div>
            </div>
          </button>
        );
      })}
    </section>
  );
}

type Catalog = Pick<DashboardData, "products" | "movements">;
function BestSellers({ metrics, data }: { metrics: DashboardMetrics; data: Catalog }) {
  const [rank, setRank] = useState<"unit" | "revenue">("unit");
  const [selectedId, setSelected] = useState<string>();
  const selected = data.products.find(p => p.id === selectedId);
  const rows = useMemo(() => metrics.top(rank), [metrics, rank]);
  function detail(id: string) {
    if (data.products.some(p => p.id === id)) setSelected(id);
    else notify.warning("Detail produk belum tersedia di Data Stok.");
  }
  return (
    <section className="card panel">
      <Heading title="Produk Terlaris" subtitle="Top 5 produk pada periode aktif">
        <div className="tabbar">
          <button className={rank === "unit" ? "active" : ""} onClick={() => setRank("unit")}>Unit</button>
          <button className={rank === "revenue" ? "active" : ""} onClick={() => setRank("revenue")}>Revenue</button>
        </div>
      </Heading>
      {rows.map((p, i) => (
        <div className="rank-row" role="button" tabIndex={0} key={p.id} onClick={() => detail(p.id)}
          onKeyDown={e => {
            if (e.key === "Enter" || e.key === " ") { e.preventDefault(); detail(p.id); }
          }}>
          <span className="rank-no">{i + 1}</span>
          <div className="rinfo"><strong>{p.name}</strong><span>{`${p.sku} · ${number(p.qty)} unit`}</span></div>
          <div className="rval"><strong>{money(p.rev)}</strong><span className="tiny muted">Revenue</span></div>
        </div>
      ))}
      {!rows.length && <div className="empty">Belum ada produk terjual pada periode ini.</div>}
      {selected && <ProductDetails product={selected} movements={data.movements}
        edit={() => navigate("stok", { edit: selected.id })}
        close={() => setSelected(undefined)} />}
    </section>
  );
}

function Overview({ metrics: m, data }: { metrics: DashboardMetrics; data: Catalog }) {
  const [aggregation, setAggregation] = useState<Aggregation>("harian");
  const [open, setOpen] = useState(false);
  const points = useMemo(() => m.points(aggregation), [m, aggregation]);
  const details = "reconciliation" in m ? m.reconciliation : undefined;
  const [start, end] = m.range;
  return (
    <>
      <div className="grid kpis">
        <Kpi title="Total Revenue" value={money(m.rev)} foot={`Margin tertimbang ${percent(m.gross, m.rev)}`} icon="trending-up" color="lime" />
        <Kpi title="Total Profit Kotor" value={money(m.gross)} foot="Revenue dikurangi HPP" icon="wallet" color="purple" />
        <Kpi title="Total Transaksi" value={`${number(m.count)} order`} foot="Berdasarkan nomor order unik" icon="shopping-bag" color="green" />
        <Kpi title="Laba Bersih" value={money(m.net)} foot="Sebelum pajak · bukan saldo kas" icon="paid" color="amber"
          action={details ? { label: "Lihat rekonsiliasi laba dan kas", open: () => setOpen(true) } : undefined}
          hint="Profit kotor − biaya platform − beban operasional − depresiasi periode (belum termasuk pajak)" />
      </div>
      <div className="panels">
        <section className="card panel">
          <Heading title="Tren Revenue & Profit" subtitle={`Perbandingan omzet dan profit kotor · ${dateFmt(start)} – ${dateFmt(end)}`}>
            <select className="sel" id="aggSelect" aria-label="Agregasi tren" value={aggregation}
              onChange={e => setAggregation(e.target.value as Aggregation)}>
              <option value="harian">Harian</option><option value="mingguan">Mingguan</option><option value="bulanan">Bulanan</option>
            </select>
          </Heading>
          <TrendChart points={points} />
        </section>
        <Shipment metrics={m} />
      </div>
      <div className="panels">
        <PlatformRevenue metrics={m} />
        <BestSellers metrics={m} data={data} />
      </div>
      {open && details && <Reconciliation {...details} range={m.range} close={() => setOpen(false)} />}
    </>
  );
}

function DashboardNotice({ message }: { message: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  return <Shell dashboard={{}}><section className="card panel">
    <Heading title="Dashboard" subtitle="Laporan bisnis aktif belum tersedia" />
    <BusinessAlert message={message} next="dashboard" />
    <Button className="mt-4" disabled={busy} onClick={() => start(() => router.refresh())}>Coba Refresh Supabase</Button>
  </section></Shell>;
}

export function Dashboard({ source }: { source: DashboardDataSource }) {
  const { data, demoStats, currentDay, period, custom } = useWorkspace();
  const business = source.mode === "supabase" ? source : undefined;
  const metrics = useMemo(() => {
    if (business) return dashboardMetrics(business.book, reportRange(business.book, period, currentDay, custom));
    if (demoStats) return demoMetrics(demoStats);
  }, [business, period, currentDay, custom, demoStats]);
  if (source.mode === "error") return <DashboardNotice message={source.message} />;
  if (!metrics) return <DashboardNotice message="Periksa kembali sesi Owner." />;
  const { net, range } = metrics;
  return <Shell dashboard={{ profit: { net, range }, alerts: business?.alerts }}>
    {business?.alerts.warning && <Alert role="status" className="mb-4">
      Data marketplace belum lengkap. {business.alerts.warning} Periksa penghasilan di Penjualan.
    </Alert>}
    {business?.catalogIncomplete && <Alert role="status" className="mb-4">
      Detail stok belum lengkap. Peringkat memakai rincian produk saat transaksi.
    </Alert>}
    <Overview metrics={metrics} data={business ?? data} />
    <Marketing />
  </Shell>;
}

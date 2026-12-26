"use client";

import { useState } from "react";
import { Heading, Kpi } from "@/components/panels";
import { ProductDetails } from "@/features/inventory/details";
import { useWorkspace } from "@/components/workspace";
import { notify } from "@/lib/notifications";
import { dateFmt, money, number, percent } from "@/lib/format";
import { navigate } from "@/lib/navigation";
import { TrendChart } from "./chart";
import { platforms, ranking, revenue, sum, trend, type Aggregation, type Product } from "./model";

const colors = ["var(--accent)", "var(--purple)", "var(--green)", "var(--amber)", "#83b8ff"];

function Shipment() {
  const { stats: { orders } } = useWorkspace();
  const groups = ["Dikirim", "Belum Dikirim"].map(status => ({
    status, count: orders.filter(o => o.shipStatus === status).length,
  }));
  const total = sum(groups, group => group.count);
  const sent = total ? groups[0].count / total * 100 : 0;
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

function PlatformRevenue() {
  const { stats: { orders, rev } } = useWorkspace();
  return (
    <section className="card panel">
      <Heading title="Revenue per Platform" subtitle="Kontribusi omzet berdasarkan kanal transaksi" />
      {platforms.map((platform, i) => {
        const value = sum(orders.filter(o => o.platform === platform), revenue);
        return (
          <button className="bar-button" key={platform} onClick={() => navigate("penjualan", { salesPlatform: platform })}>
            <div className="bar-item">
              <div className="bar-head">
                <b>{platform}</b><span>{`${money(value)} `}<span className="muted">{`(${percent(value, rev)})`}</span></span>
              </div>
              <div className="bar-track">
                <div className="bar-fill" style={{ width: `${rev ? 100 * value / rev : 0}%`, background: colors[i] }} />
              </div>
            </div>
          </button>
        );
      })}
    </section>
  );
}

function BestSellers() {
  const { stats, data, demo } = useWorkspace();
  const [rank, setRank] = useState<"unit" | "revenue">("unit");
  const [selected, setSelected] = useState<Product>();
  const rows = ranking(stats.orders, rank);
  function detail(id: string) {
    const product = data.products.find(p => p.id === id);
    if (product) setSelected(product);
    else notify.warning("Data tidak ditemukan.");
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
        edit={() => demo ? navigate("stok", { edit: selected.id }) : navigate("stok")}
        close={() => setSelected(undefined)} />}
    </section>
  );
}

export function Dashboard() {
  const { stats: m } = useWorkspace();
  const [aggregation, setAggregation] = useState<Aggregation>("harian");
  const [start, end] = m.range;
  return (
    <>
      <div className="grid kpis">
        <Kpi title="Total Revenue" value={money(m.rev)} foot={`Margin tertimbang ${percent(m.gross, m.rev)}`} icon="trending-up" color="lime" />
        <Kpi title="Total Profit Kotor" value={money(m.gross)} foot="Revenue dikurangi HPP" icon="wallet" color="purple" />
          <Kpi title="Total Transaksi" value={`${number(m.orders.length)} order`} foot="Berdasarkan nomor order unik" icon="shopping-bag" color="green" />
          <Kpi title="Laba Bersih" value={money(m.net)} foot="Sebelum pajak · bukan saldo kas" icon="paid" color="amber"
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
          <TrendChart points={trend(m.orders, aggregation, m.range)} />
        </section>
        <Shipment />
      </div>
      <div className="panels">
        <PlatformRevenue />
        <BestSellers />
      </div>
    </>
  );
}

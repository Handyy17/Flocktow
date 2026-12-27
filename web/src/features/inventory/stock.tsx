"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icon";
import { Heading, Kpi } from "@/components/panels";
import { Shell } from "@/components/shell";
import { useWorkspace } from "@/components/workspace";
import { BusinessAlert } from "@/features/auth/business-alert";
import { money, number } from "@/lib/format";
import { notify } from "@/lib/notifications";
import { sum } from "../dashboard/model";
import type { SidebarData } from "../dashboard/report";
import { ProductDetails } from "./details";
import { Scanner, StockForm, type Selection } from "./forms";
import type { Inventory, StockProduct, Movement } from "./model";
import { StockTables } from "./tables";

export function StockNotice({ loading, message, reload }: {
  loading: boolean; message?: string; reload?: () => void;
}) {
  return (
    <Shell stock={{ disabled: true, low: 0 }}>
      <section className="card panel">
        <Heading title="Data Stok Supabase" subtitle="Produk, persediaan, dan riwayat mutasi tersimpan di database." />
        {loading ? <div className="note-box" role="status">Sedang mengambil data dari Supabase...</div>
          : <BusinessAlert message={message ?? "Data stok tidak tersedia."} next="stok" />}
        <div style={{ marginTop: 15 }}>
          <button className="btn primary" onClick={reload} disabled={loading}>
            <Icon name="refresh-cw" size={15} /> Coba Refresh Supabase
          </button>
        </div>
      </section>
    </Shell>
  );
}

export function Stock({ catalog, edit, sidebar }: { catalog: Inventory; edit?: string; sidebar?: SidebarData }) {
  const { data } = useWorkspace();
  const router = useRouter();
  const [loading, start] = useTransition();
  const requested = useRef(false);
  function reload() {
    requested.current = true;
    start(() => router.refresh());
  }
  useEffect(() => {
    if (loading || !requested.current) return;
    requested.current = false;
    if (catalog.mode === "error") notify.error(`Gagal sinkronisasi stok: ${catalog.message}`);
    else if (catalog.mode === "supabase") notify.success("Data Stok berhasil disinkronkan dari Supabase.");
  }, [catalog, loading]);

  if (catalog.mode === "error") {
    return <StockNotice loading={loading} message={catalog.message} reload={reload} />;
  }
  if (catalog.mode === "demo") {
    const products = data.products.map(p => ({ ...p, size: "", color: "" }));
    const movements = data.movements.map((m, i) => ({ ...m, id: String(i) }))
      .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
    return <Catalog products={products} movements={movements} edit={edit} reload={reload} loading={loading} />;
  }
  return <Catalog key={catalog.businessId} {...catalog} reload={reload} loading={loading} sidebar={sidebar}
    edit={catalog.products.find(p => p.id === edit)?.id} />;
}

function Catalog({ businessId, products, movements, reload, loading, edit, sidebar }: {
  businessId?: string; products: StockProduct[]; movements: Movement[];
  sidebar?: SidebarData;
  reload: () => void; loading: boolean; edit?: string;
}) {
  const [selection, setSelection] = useState<Selection | null>(edit ? { kind: "edit", id: edit } : null);
  const selected = selection && "id" in selection ? products.find(p => p.id === selection.id) : undefined;
  const open = (target: Selection) => { if (!loading) setSelection(target); };
  const close = () => setSelection(null);
  const active = products.filter(p => p.active);
  const low = active.filter(p => p.stock <= p.minimum).length;
  const categories = [...new Set(products.map(p => p.category))];
  return (
    <>
      <Shell sidebar={sidebar} stock={{ add: () => open({ kind: "create" }), disabled: loading, low }}>
        <div className="grid kpis">
          <Kpi title="Jumlah SKU Aktif" value={number(active.length)} foot="Produk dan varian terdaftar" icon="package" color="lime" />
          <Kpi title="Total Unit Stok" value={number(sum(active, p => p.stock))} foot="Stok tersedia saat ini" icon="shopping-cart" color="purple" />
          <Kpi title="Nilai Persediaan" value={money(sum(active, p => p.stock * p.cost))} foot="Perhitungan berdasarkan HPP" icon="wallet" color="green" />
          <Kpi title="Stok Menipis / Habis" value={number(low)} foot="SKU perlu perhatian" icon="activity" color="amber" />
        </div>
        <StockTables products={products} movements={movements} categories={categories} demo={!businessId}
          open={open} reload={reload} loading={loading} />
      </Shell>
      {selection?.kind === "scan" && <Scanner products={products} open={open} close={close} />}
      {selection?.kind === "detail" && selected && (
        <ProductDetails product={selected} movements={movements} close={close}
          edit={() => open({ kind: "edit", id: selected.id })} />
      )}
      {(selection?.kind === "create" || (selected && (selection?.kind === "edit" || selection?.kind === "adjust"))) && (
        <StockForm product={selected} categories={categories} adjusting={selection.kind === "adjust"}
          businessId={businessId} close={close} />
      )}
    </>
  );
}

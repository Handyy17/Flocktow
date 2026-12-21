import { Detail, DetailActions, Dialog } from "@/components/dialog";
import { dateTime, money, number } from "@/lib/format";
import type { DashboardData, Product } from "../dashboard/model";
import { stockStatus } from "./model";

export function StockBadge({ product }: { product: Product }) {
  const status = stockStatus(product);
  const kind = { Habis: "danger", Menipis: "warn", Aman: "success" }[status];
  return <span className={`badge ${kind}`}>{status}</span>;
}

export function ProductDetails({ product, movements, edit, close }: {
  product: Product; movements: DashboardData["movements"]; edit: () => void; close: () => void;
}) {
  const moves = movements.filter(m => m.productId === product.id)
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp)).slice(0, 8);
  return (
    <Dialog drawer title={`Detail Produk ${product.name}`} close={close}>
      <Detail label="SKU">{product.sku}</Detail>
      <Detail label="Barcode">{product.barcode}</Detail>
      <Detail label="Varian">{product.variant}</Detail>
      <Detail label="Kategori">{product.category}</Detail>
      <Detail label="Lokasi">{product.location}</Detail>
      <Detail label="Stok">{`${number(product.stock)} unit`}</Detail>
      <Detail label="Minimum stok">{`${number(product.minimum)} unit`}</Detail>
      <Detail label="Status"><StockBadge product={product} /></Detail>
      <Detail label="HPP / unit">{money(product.cost)}</Detail>
      <Detail label="Harga jual">{money(product.price)}</Detail>
      <h3 className="sectiontitle">Mutasi Terakhir</h3>
      {moves.map((m, i) => (
        <Detail label={dateTime(m.timestamp)} key={i}>{`${m.delta > 0 ? "+" : ""}${m.delta} · ${m.type}`}</Detail>
      ))}
      <DetailActions edit={edit} close={close} />
    </Dialog>
  );
}

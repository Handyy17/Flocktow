import { Detail, DetailActions, Dialog } from "@/components/dialog";
import { Table } from "@/components/table";
import { useWorkspace } from "@/components/workspace";
import type { Range } from "@/features/dashboard/model";
import { dateFmt, money, number } from "@/lib/format";
import { annualDepreciation, bookValue, schedule } from "./depreciation";
import { assetPeriod, type Asset } from "./model";

export function AssetDetail({ asset, close, edit }: { asset: Asset; close: () => void; edit: () => void }) {
  const { currentDay } = useWorkspace();
  return <Dialog drawer title={`Detail Aset ${asset.name}`} close={close}>
    <Detail label="Kategori">{asset.category}</Detail>
    <Detail label="Tanggal pembelian">{dateFmt(asset.date)}</Detail>
    <Detail label="Harga perolehan">{money(asset.cost)}</Detail>
    <Detail label="Nilai residu">{money(asset.residual)}</Detail>
    <Detail label="Umur manfaat">{number(asset.life)} tahun</Detail>
    <Detail label="Depresiasi / tahun">{money(annualDepreciation(asset))}</Detail>
    <Detail label="Nilai buku sekarang">{money(bookValue(asset, currentDay))}</Detail>
    <h3 className="sectiontitle">Simulasi Jadwal Depresiasi</h3>
    <Table rows={schedule(asset)} reset={close} columns={[
      { label: "Periode", value: r => r.year, render: r => `Tahun ${number(r.year)}` },
      { label: "Tanggal", value: r => r.date, render: r => dateFmt(r.date) },
      { label: "Nilai Buku", right: true, className: "right num", value: r => r.book, render: r => money(r.book) },
    ]} />
    <DetailActions close={close} edit={edit} />
  </Dialog>;
}

export function PeriodDetail({ assets, range, close }: { assets: Asset[]; range: Range; close: () => void }) {
  const totals = assetPeriod(assets, range);
  const amount = (value: number) => `Rp${number(value)}`;
  return <Dialog drawer title="Penyusutan periode" close={close}>
    <p>{dateFmt(range[0])} – {dateFmt(range[1])}</p>
    <Detail label="Nilai buku awal">{amount(totals.opening)}</Detail>
    <Detail label="Pembelian (kas keluar investasi)">{amount(totals.cashOut)}</Detail>
    <Detail label="Depresiasi (beban laba rugi)">{amount(totals.depreciation)}</Detail>
    <Detail label="Nilai buku akhir">{amount(totals.closing)}</Detail>
    <p className="note-box" style={{ marginTop: 15 }}>Nilai buku akhir = nilai buku awal + pembelian − depresiasi. Perhitungan mencakup semua aset, termasuk pembelian sebelum periode dan aset Nonaktif. Status tidak menentukan tanggal penghentian penyusutan.</p>
    <button className="btn" style={{ marginTop: 15 }} onClick={close}>Tutup</button>
  </Dialog>;
}

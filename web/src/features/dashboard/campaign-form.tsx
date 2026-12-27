"use client";

import { useForm } from "react-hook-form";
import { useState } from "react";
import { Dialog } from "@/components/dialog";
import { Icon } from "@/components/icon";
import { Alert } from "@/components/ui/alert";
import { useWorkspace } from "@/components/workspace";
import { money } from "@/lib/format";
import { notify } from "@/lib/notifications";
import { adPlatforms, campaignSchema, campaignStates, type Campaign } from "./model";

const fields = [
  ["spend", "Spend Iklan (Rp)"], ["clicks", "Clicks"], ["conversions", "Conversions"],
  ["attributedRevenue", "Attributed Revenue (Rp)"],
] as const;

export function CampaignForm({ campaign, metricsOnly, close }: {
  campaign?: Campaign; metricsOnly: boolean; close: () => void;
}) {
  const { data, currentDay, saveCampaigns } = useWorkspace();
  const [error, setError] = useState("");
  const { register, handleSubmit } = useForm<Campaign>({
    defaultValues: campaign ?? {
      name: "", start: currentDay, end: currentDay, platform: adPlatforms[0], status: "Aktif",
      spend: 0, clicks: 0, conversions: 0, attributedRevenue: 0, expenseId: "",
    },
  });
  const expenses = data.expenses.filter(e => e.category === "Marketing/Endorsement");
  const title = metricsOnly ? "Input Metrik Marketing" : campaign ? "Edit Campaign" : "Tambah Campaign";
  const submit = handleSubmit(values => {
    const result = campaignSchema.safeParse({ ...values, id: campaign?.id ?? `CMP-${crypto.randomUUID()}` });
    if (!result.success) return setError("Periksa nama, tanggal campaign, dan nilai metrik. Gunakan angka nol atau lebih.");
    if (saveCampaigns(current => campaign
      ? current.map(c => c.id === campaign.id ? result.data : c)
      : [...current, result.data])) {
      close();
      notify.success("Campaign contoh tersimpan di browser ini.");
    }
  });
  return (
    <Dialog title={title} close={close} footer={
      <>
        <button className="btn" type="button" onClick={close}>Batal</button>
        <button className="btn primary" type="submit" form="campaignForm"><Icon name="check" size={15} /> Simpan</button>
      </>
    }>
      <form id="campaignForm" onSubmit={submit} onChange={() => { if (error) setError(""); }}>
        {error && <Alert variant="destructive" style={{ marginBottom: 12 }}>{error}</Alert>}
        <div className="form-grid">
          <div className="form-group">
            <label htmlFor="f_name">Nama Campaign *</label>
            <input className="field" id="f_name" type="text" required {...register("name")} />
          </div>
          <div className="form-group">
            <label htmlFor="f_platform">Platform Iklan *</label>
            <select className="sel" id="f_platform" required {...register("platform")}>
              {adPlatforms.map(p => <option key={p}>{p}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="f_start">Tanggal Mulai *</label>
            <input className="field" id="f_start" type="date" required {...register("start")} />
          </div>
          <div className="form-group">
            <label htmlFor="f_end">Tanggal Akhir *</label>
            <input className="field" id="f_end" type="date" required {...register("end")} />
          </div>
          <div className="form-group">
            <label htmlFor="f_status">Status *</label>
            <select className="sel" id="f_status" required {...register("status")}>
              {campaignStates.map(s => <option key={s}>{s}</option>)}
            </select>
          </div>
          {fields.map(([key, label]) => (
            <div className="form-group" key={key}>
              <label htmlFor={`f_${key}`}>{label} *</label>
              <input className="field" id={`f_${key}`} type="number" min={0} required
                {...register(key, { valueAsNumber: true })} />
            </div>
          ))}
          <div className="form-group">
            <label htmlFor="f_expenseId">Referensi Biaya Marketing</label>
            <select className="sel" id="f_expenseId" {...register("expenseId")}>
              <option value="">Tanpa referensi</option>
              {expenses.map(e => <option key={e.id} value={e.id}>{e.id} · {money(e.amount)}</option>)}
            </select>
          </div>
        </div>
        <p className="note" style={{ marginTop: 12 }}>Ini data contoh. Perubahan hanya tersimpan di browser ini. Untuk mencatat biaya iklan bisnis, buka Operasional dan periksa dahulu apakah biayanya sudah tercatat.</p>
      </form>
    </Dialog>
  );
}

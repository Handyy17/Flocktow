import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { useConfirmation } from "@/components/confirm-dialog";
import { Detail, Dialog } from "@/components/dialog";
import { Alert } from "@/components/ui/alert";
import { dateTime } from "@/lib/format";
import { notify } from "@/lib/notifications";
import { createStudioScreen, revokeStudioScreen, studioScreens } from "./account-actions";
import type { ScreenList, StudioScreen } from "./model";

const offline = { error: "Belum ada jawaban dari server. Periksa koneksi internet, tutup dialog ini, lalu periksa kembali daftar layar." };

export function ScreensDialog({ businessId, close }: { businessId: string; close: () => void }) {
  const confirm = useConfirmation();
  const [list, setList] = useState<ScreenList>();
  const [handover, setHandover] = useState<{ name: string; email: string; password: string }>();
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const submit = useRef<HTMLButtonElement>(null);
  const { error, ready, screens } = list ?? {};
  const full = (screens?.length ?? 0) >= 10;

  useLayoutEffect(() => {
    // Disabling the submit button can drop focus outside the modal on error.
    if (!busy && document.activeElement === document.body) submit.current?.focus();
  }, [busy]);

  useEffect(() => {
    let current = true;
    studioScreens(businessId).catch(() => offline).then(result => { if (current) setList(result); });
    return () => { current = false; };
  }, [businessId, version]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get("name")).trim();
    setBusy(true);
    const result = await createStudioScreen(businessId, name, String(fields.get("email"))).catch(() => offline);
    setBusy(false);
    setVersion(v => v + 1);
    if ("error" in result) notify.error(result.error);
    else setHandover({ name, ...result });
  }
  const revoke = (screen: StudioScreen) => confirm({
    title: "Cabut layar QR?",
    description: `${screen.name} langsung berhenti menampilkan QR. Perangkatnya perlu akun layar baru.`,
    actionLabel: "Cabut Layar", destructive: true,
    async run() {
      const result = await revokeStudioScreen(businessId, screen.id).catch(() => offline);
      if ("error" in result) throw Error(result.error);
      setVersion(v => v + 1);
      if (result.removed) notify.success("Layar QR sudah dicabut.");
      else notify.warning("Layar QR sudah dicabut. Akun masuknya belum terhapus, tetapi tidak bisa menampilkan QR.");
    },
  });
  async function copy({ name, email, password }: { name: string; email: string; password: string }) {
    try {
      await navigator.clipboard.writeText(`Layar QR ${name}\nMasuk: ${location.origin}/login\nEmail: ${email}\nKata sandi: ${password}`);
      setCopied(true);
      notify.success("Data masuk sudah disalin.");
    } catch { notify.error("Belum bisa menyalin. Pilih teksnya, lalu salin secara manual."); }
  }
  function leave() {
    if (busy) return;
    if (handover && !copied) return notify.warning("Kata sandi ini hanya tampil sekali. Salin dahulu atau pilih Selesai.");
    close();
  }
  const done = () => { setHandover(undefined); setCopied(false); };

  if (handover) return <Dialog title="Data Masuk Layar" close={leave} footer={<>
    <button className="btn" type="button" onClick={done}>Selesai</button>
    <button className="btn primary" type="button" onClick={() => copy(handover)}>{copied ? "Salin Lagi" : "Salin Data Masuk"}</button>
  </>}>
    <div className="host-account">
      <h3>{handover.name}</h3>
      <Detail label="Alamat masuk">{`${location.origin}/login`}</Detail>
      <Detail label="Email">{handover.email}</Detail>
      <Detail label="Kata sandi"><code>{handover.password}</code></Detail>
      <p className="note-box">Masukkan data ini di perangkat studio. Kata sandi hanya tampil sekali. Jika lupa, cabut layar ini lalu buat yang baru.</p>
    </div>
  </Dialog>;

  return <Dialog title="Layar QR Studio" close={leave} footer={<>
    <button className="btn" type="button" disabled={busy} onClick={leave}>Kembali</button>
    {ready && !full && <button ref={submit} className="btn primary" form="screenForm" type="submit" disabled={busy}>{busy ? "Membuat layar." : "Buat Layar"}</button>}
  </>}>
    <div className="host-account">
      {!list && <p className="muted small" role="status">Memuat layar.</p>}
      {error && <Alert variant="destructive">{error}</Alert>}
      {screens && !screens.length && <p className="muted small">Belum ada layar QR.</p>}
      {screens?.map(screen => <div className="detail-row screen-row" key={screen.id}>
        <span><b>{screen.name}</b><br />{screen.email} ·{" "}
          {screen.lastSignInAt ? `terakhir masuk ${dateTime(screen.lastSignInAt)} WIB` : "belum pernah masuk"}</span>
        <button className="btn danger" type="button" disabled={busy} aria-label={`Cabut ${screen.name}`} onClick={() => revoke(screen)}>Cabut</button>
      </div>)}
      {ready && !full && <form id="screenForm" method="post" onSubmit={create} aria-busy={busy}>
        <h3 className="sectiontitle">Tambah Layar</h3>
        <p className="note">Akun ini hanya menampilkan QR. Tidak ada data bisnis yang bisa dibukanya.</p>
        <div className="form-grid">
          <div className="form-group full"><label htmlFor="f_screen_name">Nama Layar *</label>
            <input className="field" id="f_screen_name" name="name" type="text" required maxLength={60} autoComplete="off"
              placeholder="Contoh: Studio lantai 1" disabled={busy} /></div>
          <div className="form-group full"><label htmlFor="f_screen_email">Email Layar *</label>
            <input className="field" id="f_screen_email" name="email" type="email" required maxLength={254} autoComplete="off"
              autoCapitalize="none" spellCheck={false} aria-describedby="f_screen_email_hint" disabled={busy} />
            <span className="hint" id="f_screen_email_hint">Gunakan alamat yang Anda kuasai. Flocktow tidak mengirim email ke alamat ini.</span></div>
        </div>
      </form>}
      {ready === false && <p className="note-box">Pembuatan layar belum bisa dipakai. Hubungi pengelola Flocktow.</p>}
      {full && <p className="note-box">Sudah ada 10 layar aktif. Cabut yang tidak dipakai untuk menambah.</p>}
    </div>
  </Dialog>;
}

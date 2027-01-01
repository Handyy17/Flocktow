import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { useConfirmation } from "@/components/confirm-dialog";
import { Detail, Dialog } from "@/components/dialog";
import { Alert } from "@/components/ui/alert";
import { dateTime } from "@/lib/format";
import { notify } from "@/lib/notifications";
import { createHostAccount, hostAccount, resetHostPassword, revokeHostAccount } from "./account-actions";
import type { AccountState, Host, HostAccount } from "./model";

const offline = { error: "Belum ada jawaban dari server. Periksa koneksi internet, tutup dialog ini, lalu periksa kembali status akun." };

// The confirmation dialog shows a thrown message and stays open.
async function confirmed<T extends object>(action: Promise<T | { error: string }>) {
  const result = await action.catch(() => offline);
  if ("error" in result) throw Error(result.error);
  return result;
}

function Details({ host, account }: { host: Host; account: HostAccount }) {
  const [label, color] = !host.active ? ["Host nonaktif", "danger"]
    : account.resetPending ? ["Atur ulang belum selesai", "warn"]
    : account.mustChangePassword ? ["Menunggu kata sandi baru", "warn"] : ["Aktif", "success"];
  return <>
    <Detail label="Email">{account.email}</Detail>
    <Detail label="Status"><span className={`badge ${color}`}>{label}</span></Detail>
    <Detail label="Dibuat">{`${dateTime(account.createdAt)} WIB`}</Detail>
    <Detail label="Terakhir masuk">{account.lastSignInAt ? `${dateTime(account.lastSignInAt)} WIB` : "Belum pernah"}</Detail>
  </>;
}

export function AccountDialog({ businessId, host, close }: { businessId: string; host: Host; close: () => void }) {
  const confirm = useConfirmation();
  const [state, setState] = useState<AccountState>();
  const [handover, setHandover] = useState<{ email: string; password: string }>();
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const submit = useRef<HTMLButtonElement>(null);
  const { error, ready, account } = state ?? {};
  const form = ready && !account && host.active;

  useLayoutEffect(() => {
    // Disabling the submit button can drop focus outside the modal on error.
    if (!busy && document.activeElement === document.body) submit.current?.focus();
  }, [busy]);

  useEffect(() => {
    let current = true;
    hostAccount(businessId, host.id).catch(() => offline).then(result => { if (current) setState(result); });
    return () => { current = false; };
  }, [businessId, host.id]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email"));
    setBusy(true);
    const result = await createHostAccount(businessId, host.id, email).catch(() => offline);
    setBusy(false);
    if ("error" in result) notify.error(result.error);
    else setHandover(result);
  }
  const reset = () => account && confirm({
    title: "Atur ulang kata sandi Host?",
    description: `Kata sandi lama langsung tidak berlaku, dan ${host.name} keluar dari semua perangkat.`,
    actionLabel: "Atur Ulang",
    run: async () => setHandover(await confirmed(resetHostPassword(businessId, host.id, account.revision))),
  });
  const revoke = () => account && confirm({
    title: "Cabut akses Host?",
    description: `${host.name} langsung kehilangan akses ke data Flocktow. Jadwal dan riwayat absensinya tetap tersimpan.`,
    actionLabel: "Cabut Akses", destructive: true,
    run: async () => {
      const { removed } = await confirmed(revokeHostAccount(businessId, host.id, account.revision));
      setState({ ready });
      if (removed) notify.success("Akses Host sudah dicabut.");
      else notify.warning("Akses Host sudah dicabut. Akun masuknya belum terhapus, tetapi tidak bisa membuka data.");
    },
  });
  async function copy({ email, password }: { email: string; password: string }) {
    try {
      await navigator.clipboard.writeText(
        `Akun Flocktow untuk ${host.name}\nMasuk: ${location.origin}/login\nEmail: ${email}\nKata sandi sementara: ${password}`);
      setCopied(true);
      notify.success("Data masuk sudah disalin.");
    } catch { notify.error("Belum bisa menyalin. Pilih teksnya, lalu salin secara manual."); }
  }
  function leave() {
    if (busy) return;
    if (handover && !copied) return notify.warning("Kata sandi ini hanya tampil sekali. Salin dahulu atau pilih Selesai.");
    close();
  }

  if (handover) return <Dialog title="Data Masuk Host" close={leave} footer={<>
    <button className="btn" type="button" onClick={close}>Selesai</button>
    <button className="btn primary" type="button" onClick={() => copy(handover)}>{copied ? "Salin Lagi" : "Salin Data Masuk"}</button>
  </>}>
    <div className="host-account">
      <h3>{host.name}</h3>
      <Detail label="Alamat masuk">{`${location.origin}/login`}</Detail>
      <Detail label="Email">{handover.email}</Detail>
      <Detail label="Kata sandi sementara"><code>{handover.password}</code></Detail>
      <p className="note-box">Kirim data ini langsung ke Host. Kata sandi ini hanya tampil sekali, dan Host wajib menggantinya saat pertama masuk.</p>
    </div>
  </Dialog>;

  return <Dialog title="Akun Host" close={leave} footer={<>
    <button className="btn" type="button" disabled={busy} onClick={leave}>Kembali</button>
    {form && <button ref={submit} className="btn primary" form="accountForm" type="submit" disabled={busy}>{busy ? "Membuat akun." : "Buat Akun"}</button>}
  </>}>
    <div className="host-account">
      <h3>{host.name}</h3>
      {!state && <p className="muted small" role="status">Memuat akun.</p>}
      {error && <Alert variant="destructive">{error}</Alert>}
      {account && <>
        <Details host={host} account={account} />
        {account.resetPending && <p className="note-box">Jika kata sandi baru belum muncul setelah satu menit, atur ulang lagi.</p>}
        <div className="flex wrap">
          <button className="btn" type="button" disabled={!ready} onClick={reset}>Atur Ulang Kata Sandi</button>
          <button className="btn danger" type="button" onClick={revoke}>Cabut Akses</button>
        </div>
      </>}
      {form && <form id="accountForm" method="post" onSubmit={create} aria-busy={busy}>
        <p className="note">Host memakai akun ini untuk melihat jadwalnya sendiri. Penjualan, stok, keuangan dan data Host lain tetap tertutup.</p>
        <div className="form-group"><label htmlFor="f_email">Email Host *</label>
          <input className="field" id="f_email" name="email" type="email" required maxLength={254} autoComplete="off"
            autoCapitalize="none" spellCheck={false} aria-describedby="f_email_hint" disabled={busy} />
          <span className="hint" id="f_email_hint">Dipakai untuk masuk. Flocktow tidak mengirim email ke alamat ini.</span></div>
      </form>}
      {ready && !account && !host.active && <p className="note-box">Host ini nonaktif. Aktifkan dahulu melalui Edit untuk membuat akun.</p>}
      {ready === false && <p className="note-box">
        {account ? "Atur ulang kata sandi belum bisa dipakai." : "Pembuatan akun Host belum bisa dipakai."} Hubungi pengelola Flocktow.</p>}
    </div>
  </Dialog>;
}

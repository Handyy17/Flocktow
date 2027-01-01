"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useBusinessRefresh } from "@/components/business-refresh";
import { Icon } from "@/components/icon";
import { Heading } from "@/components/panels";
import { ThemeToggle } from "@/components/theme-toggle";
import { Alert } from "@/components/ui/alert";
import { dayNames, shiftsOn, type Host, type Shift } from "@/features/attendance/model";
import { weekday, weekOf } from "@/features/attendance/time";
import { useServerTime } from "@/features/attendance/use-server-time";
import { useLogout } from "@/features/auth/use-logout";
import { useSessionSync } from "@/features/auth/use-session-sync";
import { dateFmt, today } from "@/lib/format";
import { notify } from "@/lib/notifications";
import { choosePassword } from "./actions";
import { currentShifts, newPassword } from "./model";
import type { HostView } from "./queries";

function PasswordForm({ email }: { email: string }) {
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const password = String(fields.get("password"));
    const checked = newPassword.safeParse(password);
    if (!checked.success) return setError(checked.error.issues[0].message);
    if (password !== fields.get("repeat")) return setError("Kedua kata sandi belum sama.");
    setBusy(true);
    setError("");
    const result = await choosePassword(email, password)
      .catch(() => ({ error: "Kata sandi belum dapat disimpan. Periksa koneksi internet dan coba lagi." }));
    setBusy(false);
    if (result.error) setError(result.error);
    else notify.success("Kata sandi baru sudah tersimpan.");
  }

  const field = { className: "field", type: visible ? "text" : "password", autoComplete: "new-password", required: true, disabled: busy };
  return <section className="card panel">
    <Heading title="Buat kata sandi baru" subtitle="Anda masuk dengan kata sandi sementara. Ganti dahulu agar hanya Anda yang mengetahuinya." />
    <form method="post" onSubmit={submit} aria-busy={busy}>
      <noscript>Aktifkan JavaScript untuk menyimpan kata sandi baru.</noscript>
      {/* Lets a password manager store the new password with the right account. */}
      <input type="email" name="email" autoComplete="username" value={email} readOnly hidden />
      <div className="form-group"><label htmlFor="newPassword">Kata sandi baru</label>
        <input {...field} id="newPassword" name="password" aria-describedby="passwordHint" />
        <span className="hint" id="passwordHint">Minimal 8 karakter.</span></div>
      <div className="form-group"><label htmlFor="repeatPassword">Ulangi kata sandi baru</label>
        <input {...field} id="repeatPassword" name="repeat" /></div>
      <label className="host-check"><input type="checkbox" checked={visible} onChange={e => setVisible(e.target.checked)} />Tampilkan kata sandi</label>
      {error && <Alert variant="destructive">{error}</Alert>}
      <button className="btn primary" type="submit" disabled={busy}>{busy ? "Menyimpan." : "Simpan Kata Sandi"}</button>
    </form>
  </section>;
}

const hours = (s: Shift) => `${s.shiftStart} - ${s.shiftEnd}`;
const overnight = (s: Shift) => s.shiftEnd < s.shiftStart;

function Schedule({ host, now: serverTime }: { host: Host; now: number }) {
  const now = useServerTime(serverTime);
  const day = today(new Date(now));
  const shifts = currentShifts(host, now);
  return <>
    <section className="card panel">
      <Heading title="Shift Hari Ini" subtitle={`${dayNames[weekday(day) - 1]}, ${dateFmt(day)}`} />
      {shifts.length ? shifts.map(s => <div className="host-shift" key={s.date + s.shiftStart}>
        <div><strong className="num">{hours(s)}</strong>
          {(s.date !== day || overnight(s)) && <span>{s.date !== day ? "Dimulai kemarin" : "Selesai esok hari"}</span>}</div>
        <span className="badge neutral">{s.location}</span>
      </div>) : <p className="muted">Tidak ada shift hari ini.</p>}
    </section>
    <section className="card panel">
      <Heading title="Jadwal Mingguan" subtitle="Berulang setiap pekan" />
      {weekOf(day).map((date, i) => <div className="detail-row" key={date} aria-current={date === day ? "date" : undefined}>
        <span>{dayNames[i]}</span>
        <b>{shiftsOn(host, i + 1).map(s => <span className="num" key={s.shiftStart}>{`${hours(s)} \u00b7 ${s.location}`}</span>)}
          {!shiftsOn(host, i + 1).length && <span className="muted">Tidak ada shift</span>}</b>
      </div>)}
    </section>
    <p className="note-box">Semua jam dalam WIB. Kehadiran Anda masih dicatat oleh Owner, dan absen mandiri belum tersedia di halaman ini.</p>
  </>;
}

export function HostPage({ email, view }: { email: string; view: HostView }) {
  const router = useRouter();
  const logout = useLogout();
  const title = useRef<HTMLHeadingElement>(null);
  const previous = useRef(view.kind);
  useSessionSync();
  // Coming back to this tab rereads the schedule and notices a closed account.
  useBusinessRefresh(true);
  useEffect(() => {
    // The form with the focused button has just been replaced.
    if (previous.current !== view.kind) title.current?.focus({ preventScroll: true });
    previous.current = view.kind;
  }, [view.kind]);
  const name = view.kind === "home" ? view.host.name : view.kind === "password" ? view.name : undefined;

  return <div className="host">
    <header className="between">
      <div className="brand">
        <span className="brand-symbol" aria-hidden="true" />
        <div><strong>Flocktow<span className="host-dot">.</span></strong><span>Mode Host</span></div>
      </div>
      <div className="flex">
        <ThemeToggle />
        <button type="button" className="iconbtn" title="Keluar" aria-label="Keluar" onClick={logout}><Icon name="logout" /></button>
      </div>
    </header>
    <main>
      <div className="host-person">
        <h1 tabIndex={-1} ref={title}>{name ? `Halo, ${name}` : "Halaman Host"}</h1>
        <p className="muted">{email}</p>
      </div>
      {view.kind === "home" ? <Schedule host={view.host} now={view.now} />
        : view.kind === "password" ? <PasswordForm email={email} />
        : <section className="card panel">
          <Alert variant="destructive">{view.message}</Alert>
          {view.kind === "failed" ? <button type="button" className="btn primary" onClick={() => router.refresh()}>Coba lagi</button>
            : <button type="button" className="btn" onClick={logout}>Keluar</button>}
        </section>}
    </main>
  </div>;
}

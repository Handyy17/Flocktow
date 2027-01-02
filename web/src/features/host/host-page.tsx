"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useBusinessRefresh } from "@/components/business-refresh";
import { useConfirmation } from "@/components/confirm-dialog";
import { Icon } from "@/components/icon";
import { Heading } from "@/components/panels";
import { ThemeToggle } from "@/components/theme-toggle";
import { Alert } from "@/components/ui/alert";
import { dayNames, shiftsOn, type Attendance, type Host, type Shift } from "@/features/attendance/model";
import { earlyCheckIn, hhmm, shiftStartAt, weekday, weekOf } from "@/features/attendance/time";
import { useServerTime } from "@/features/attendance/use-server-time";
import { useLogout } from "@/features/auth/use-logout";
import { useSessionSync } from "@/features/auth/use-session-sync";
import { dateFmt } from "@/lib/format";
import { notify } from "@/lib/notifications";
import { choosePassword, punch } from "./actions";
import { newPassword, punchCards, type Card } from "./model";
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

const hours = (s: Pick<Shift, "shiftStart" | "shiftEnd">) => `${s.shiftStart} - ${s.shiftEnd}`;
const overnight = (s: Pick<Shift, "shiftStart" | "shiftEnd">) => s.shiftEnd < s.shiftStart;
const offline = { error: "Belum ada jawaban dari server. Periksa koneksi internet, lalu coba lagi.", code: undefined, final: false };
const checking = (card: Card) => card.state === "checkIn" || card.state === "open";

function cardText(card: Card) {
  const { record, state } = card;
  if (state === "open") return `Sedang bekerja sejak ${hhmm(record!.checkIn)}`;
  if (state === "done") return `Selesai \u00b7 ${hhmm(record!.checkIn)} - ${hhmm(record!.checkOut)}`;
  if (state === "absent") return `Dicatat Owner: ${record!.status}`;
  if (state === "early") return `Check-in dibuka pukul ${hhmm(new Date(shiftStartAt(card.date, card) - earlyCheckIn).toISOString())}`;
  if (state === "checkIn") return "Check-in sudah dibuka";
  if (state === "waiting") return "Check-out shift sebelumnya terlebih dahulu.";
  if (state === "missed") return "Shift selesai tanpa check-in. Jika Anda hadir, hubungi Owner.";
  if (state === "unfinished") return "Check-out belum tercatat. Minta Owner mengoreksinya.";
  return "Jam ini sudah dicatat. Jika keliru, hubungi Owner.";
}

function Note({ tone, children, ...props }: { tone: "info" | "warning"; children: string; role?: "status" }) {
  return <p className={`note-box host-note ${tone}`} {...props}><Icon name={tone} size={18} /><span>{children}</span></p>;
}

function Schedule({ host, records, now: serverTime, code: scanned }: { host: Host; records: Attendance[]; now: number; code?: string }) {
  const now = useServerTime(serverTime);
  const confirm = useConfirmation();
  const [code, setCode] = useState(scanned);
  const [pending, setPending] = useState<string>();
  const [problem, setProblem] = useState("");
  // A retry after a lost answer repeats the same request instead of writing twice.
  const requests = useRef(new Map<string, string>());
  const { cards, forgotten, today: day } = punchCards(host, records, now);
  const needsCode = (card: Card) => card.location === "Studio" && !code;

  async function send(card: Card) {
    const kind = card.state === "open" ? "checkOut" : "checkIn";
    const key = `${kind}/${card.date}/${card.shiftStart}`;
    const request = requests.current.get(key) ?? crypto.randomUUID();
    requests.current.set(key, request);
    setProblem("");
    const studio = card.location === "Studio" ? code ?? null : null;
    const result = await punch(kind === "checkOut" ? { kind, request, id: card.record!.id, code: studio }
      : { kind, request, date: card.date, shiftStart: card.shiftStart, code: studio }).catch(() => offline);
    if (result.final) requests.current.delete(key);
    // Each scan is used once. An expired code must be scanned again.
    if (!result.error || result.code === "QA001") {
      setCode(undefined);
      window.history.replaceState(null, "", "/host");
    }
    if (!result.error) notify.success(kind === "checkIn" ? "Check-in tercatat." : "Check-out tercatat.");
    return result.error;
  }

  async function checkIn(card: Card, element: HTMLElement | null) {
    if (pending) return;
    setPending(`${card.date}/${card.shiftStart}`);
    const error = await send(card);
    setPending(undefined);
    if (error) setProblem(error);
    else element?.focus({ preventScroll: true });
  }
  const checkOut = (card: Card) => confirm({
    title: "Check-out sekarang?",
    description: "Jam selesai dicatat dengan waktu server. Sesudah itu hanya Owner yang dapat mengubahnya.",
    actionLabel: "Check-out",
    async run() {
      const error = await send(card);
      if (error) throw Error(error);
    },
  });

  return <>
    <section className="card panel">
      <Heading title="Shift Hari Ini" subtitle={`${dayNames[weekday(day) - 1]}, ${dateFmt(day)}`} />
      {problem && <Alert variant="destructive">{problem}</Alert>}
      {code && cards.some(c => checking(c) && c.location === "Studio") &&
        <Note tone="warning" role="status">QR studio terbaca. Tekan tombol sekarang, sebelum kode kedaluwarsa.</Note>}
      {forgotten.map(a => <p className="note-box" key={a.id}>
        {`Check-out ${dateFmt(a.date)} (${hours(a)}) belum tercatat. Minta Owner mengoreksinya.`}</p>)}
      {cards.length ? cards.map(card => {
        const key = `${card.date}/${card.shiftStart}`;
        const action = card.state === "open" ? "Check-out" : "Check-in";
        const hint = card.date < day ? "Dimulai kemarin" : card.date > day ? "Dimulai esok hari" : overnight(card) ? "Selesai esok hari" : "";
        // At night the same hours can be listed twice, so the day is part of the name.
        return <div className="host-card" key={key} tabIndex={-1} role="group"
          aria-label={`Shift ${hours(card)}${hint && `, ${hint.toLowerCase()}`}`}>
          <div className="host-shift">
            <div><strong className="num">{hours(card)}</strong>
              {hint && <span>{hint}</span>}</div>
            <span className="badge neutral">{card.location}</span>
          </div>
          <p className={`host-state ${card.state === "open" ? "working" : card.state !== "checkIn" ? "" : needsCode(card) ? "scan" : "ready"}`}>{cardText(card)}</p>
          {checking(card) && (needsCode(card)
            ? <Note tone="info">{`Scan QR di layar studio dengan kamera ponsel untuk ${action.toLowerCase()}.`}</Note>
            : <button type="button" className="btn primary" aria-disabled={!!pending} onClick={event => {
              if (card.state === "open") checkOut(card);
              else void checkIn(card, event.currentTarget.parentElement);
            }}>{pending === key ? "Menyimpan." : action}</button>)}
        </div>;
      }) : <p className="muted">Tidak ada shift hari ini.</p>}
    </section>
    <section className="card panel">
      <Heading title="Jadwal Mingguan" subtitle="Berulang setiap pekan" />
      {weekOf(day).map((date, i) => <div className="detail-row" key={date} aria-current={date === day ? "date" : undefined}>
        <span>{dayNames[i]}</span>
        <b>{shiftsOn(host, i + 1).map(s => <span className="num" key={s.shiftStart}>{`${hours(s)} \u00b7 ${s.location}`}</span>)}
          {!shiftsOn(host, i + 1).length && <span className="muted">Tidak ada shift</span>}</b>
      </div>)}
    </section>
    <p className="note-box">Semua jam dalam WIB. Shift studio memakai QR di layar studio, shift rumah cukup tombol.
      Check-in dibuka 30 menit sebelum shift.</p>
  </>;
}

export function HostPage({ email, view, code }: { email: string; view: HostView; code?: string }) {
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
      {view.kind === "home" ? <Schedule host={view.host} records={view.records} now={view.now} code={code} />
        : view.kind === "password" ? <PasswordForm email={email} />
        : <section className="card panel">
          <Alert variant="destructive">{view.message}</Alert>
          {view.kind === "failed" ? <button type="button" className="btn primary" onClick={() => router.refresh()}>Coba lagi</button>
            : <button type="button" className="btn" onClick={logout}>Keluar</button>}
        </section>}
    </main>
  </div>;
}

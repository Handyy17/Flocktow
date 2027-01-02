"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link, { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { useBusinessRefresh } from "@/components/business-refresh";
import { ConfirmationProvider } from "@/components/confirm-dialog";
import { Icon, type IconName } from "@/components/icon";
import { Heading } from "@/components/panels";
import { ThemeToggle } from "@/components/theme-toggle";
import { Alert } from "@/components/ui/alert";
import type { Account } from "@/features/auth/session";
import { useLogout } from "@/features/auth/use-logout";
import { useSessionSync } from "@/features/auth/use-session-sync";
import { notify } from "@/lib/notifications";
import "@/styles/host.css";
import { choosePassword } from "./actions";
import { newPassword } from "./model";
import type { HostNotice } from "./queries";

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

const menus: { href: string; label: string; icon: IconName }[] = [
  { href: "/host", label: "Beranda", icon: "home" },
  { href: "/host/jadwal", label: "Jadwal", icon: "calendar-check" },
  { href: "/host/riwayat", label: "Riwayat", icon: "history" },
];

// The pages are read from the server on every visit, so show the tap at once.
function MenuLabel({ icon, label }: { icon: IconName; label: string }) {
  const { pending } = useLinkStatus();
  return <span className={pending ? "pending" : undefined}><Icon name={icon} size={22} />{label}</span>;
}

type Props = { account: Account; notice?: HostNotice; title: string; current: string; children: ReactNode };

function Frame({ account: { email }, notice, title, current, children }: Props) {
  const kind = notice?.kind;
  const router = useRouter();
  const logout = useLogout();
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef(kind);
  useSessionSync();
  // Coming back to this tab rereads the page and notices a closed account.
  useBusinessRefresh(true);
  useEffect(() => {
    // The form with the focused button has just been replaced.
    if (previous.current !== kind) heading.current?.focus({ preventScroll: true });
    previous.current = kind;
  }, [kind]);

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
        <h1 tabIndex={-1} ref={heading}>{!notice ? title : notice.kind === "password" ? `Halo, ${notice.name}` : "Halaman Host"}</h1>
        <p className="muted">{email}</p>
      </div>
      {!notice ? children : notice.kind === "password" ? <PasswordForm email={email} /> : <section className="card panel">
        <Alert variant="destructive">{notice.message}</Alert>
        {notice.kind === "failed" ? <button type="button" className="btn primary" onClick={() => router.refresh()}>Coba lagi</button>
          : <button type="button" className="btn" onClick={logout}>Keluar</button>}
      </section>}
    </main>
    {/* One page that cannot be read must not block the way to the others. */}
    {(!notice || notice.kind === "failed") && <nav className="host-nav" aria-label="Menu Host">
      {menus.map(({ href, ...menu }) => <Link href={href} key={href} prefetch={false} aria-current={href === current ? "page" : undefined}>
        <MenuLabel {...menu} /></Link>)}
    </nav>}
  </div>;
}

export function HostShell(props: Props) {
  return <ConfirmationProvider key={props.account.id}><Frame {...props} /></ConfirmationProvider>;
}

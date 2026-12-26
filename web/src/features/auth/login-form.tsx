"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { menuFrom, type Menu } from "@/lib/navigation";
import { login } from "./actions";

function notifyTabs() {
  const channel = new BroadcastChannel("flocktow-auth");
  channel.postMessage("changed");
  channel.close();
}

export function LoginForm({ loggedOut, destination }: { loggedOut: boolean; destination?: Menu }) {
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState("");
  const prompt = loggedOut ? "Anda berhasil logout." : "Silakan login dengan akun yang sudah dibuat.";
  useEffect(() => { if (loggedOut) notifyTabs(); }, [loggedOut]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email") ?? "").trim();
    const password = String(data.get("password") ?? "");
    if (!email || !password) return setError("Email dan password wajib diisi.");
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const message = await login(email, password);
      if (!message) {
        notifyTabs();
        const target = menuFrom(window.location.hash) ?? destination ?? "dashboard";
        window.location.replace(`/${target}?welcome=1`);
        return;
      }
      setError(message);
    } catch {
      setError("Login gagal: Periksa jaringan dan konfigurasi.");
    }
    pending.current = false;
    setBusy(false);
  }

  return (
    <form id="flocktowAuthForm" method="post" autoComplete="on" onSubmit={submit}>
      <div className="auth-field">
        <label className="auth-label" htmlFor="flocktowEmail">Alamat Email</label>
        <div className="auth-input-wrap">
          <input className="auth-input" id="flocktowEmail" type="email" name="email" autoComplete="username"
            placeholder="nama@perusahaan.com" required maxLength={254} />
        </div>
      </div>
      <div className="auth-field">
        <label className="auth-label" htmlFor="flocktowPassword">Password</label>
        <div className="auth-input-wrap">
          <input className="auth-input" id="flocktowPassword" type={visible ? "text" : "password"} name="password"
            autoComplete="current-password" placeholder="Masukkan password" required />
          <button className="auth-toggle" id="toggleAuthPassword" type="button" aria-pressed={visible}
            aria-label={visible ? "Sembunyikan password" : "Tampilkan password"} onClick={() => setVisible(!visible)}>
            {visible ? "Sembunyikan" : "Lihat"}
          </button>
        </div>
      </div>
      <button className="auth-submit" type="submit" id="authSubmit" disabled={busy}>
        {busy ? "Memproses..." : "Masuk ke Dashboard"}
      </button>
      {error ? <Alert id="authMessage" className="auth-message error" variant="destructive">{error}</Alert>
        : <div id="authMessage" className="auth-message" role="status">
          {busy ? "Memverifikasi email dan password..." : prompt}
        </div>}
    </form>
  );
}

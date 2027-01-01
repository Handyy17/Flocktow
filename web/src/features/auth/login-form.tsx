"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Icon } from "@/components/icon";
import { menuFrom, type Menu } from "@/lib/navigation";
import { login } from "./actions";

function notifyTabs() {
  const channel = new BroadcastChannel("flocktow-auth");
  channel.postMessage("changed");
  channel.close();
}

export function LoginForm({ loggedOut, destination, demo, code }: {
  loggedOut: boolean; destination?: Menu; demo: boolean; code?: string;
}) {
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState("");
  const prompt = loggedOut ? "Anda telah keluar dari akun." : demo ? "Mode demo · Gunakan akun contoh." : "";
  useEffect(() => { if (loggedOut) notifyTabs(); }, [loggedOut]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email") ?? "").trim();
    const password = String(data.get("password") ?? "");
    if (!email || !password) return setError("Isi email dan kata sandi Anda.");
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const { error, role } = await login(email, password);
      if (!error) {
        notifyTabs();
        const target = menuFrom(window.location.hash) ?? destination ?? "dashboard";
        // A Host who scanned the studio QR keeps its code through the login.
        window.location.replace(role === "host" ? code ? `/host?k=${code}` : "/host"
          : role === "screen" ? "/layar" : `/${target}?welcome=1`);
        return;
      }
      setError(error);
    } catch {
      setError("Belum bisa masuk. Periksa koneksi internet dan coba lagi.");
    }
    pending.current = false;
    setBusy(false);
  }

  return (
    <form id="flocktowAuthForm" method="post" autoComplete="on" onSubmit={submit}>
      <div className="auth-field">
        <label className="auth-label" htmlFor="flocktowEmail">Alamat email</label>
        <div className="auth-input-wrap">
          <input className="auth-input" id="flocktowEmail" type="email" name="email" autoComplete="username"
            placeholder="nama@perusahaan.com" autoCapitalize="none" spellCheck={false} required maxLength={254} />
        </div>
      </div>
      <div className="auth-field">
        <label className="auth-label" htmlFor="flocktowPassword">Kata sandi</label>
        <div className="auth-input-wrap">
          <input className="auth-input" id="flocktowPassword" type={visible ? "text" : "password"} name="password"
            autoComplete="current-password" placeholder="Masukkan kata sandi" required />
          <button className="auth-toggle" id="toggleAuthPassword" type="button" aria-controls="flocktowPassword"
            aria-label={visible ? "Sembunyikan kata sandi" : "Lihat kata sandi"} onClick={() => setVisible(!visible)}>
            <Icon name={visible ? "eye-off" : "eye"} size={18} />
            {visible ? "Sembunyikan" : "Lihat"}
          </button>
        </div>
      </div>
      <button className="auth-submit" type="submit" id="authSubmit" disabled={busy}>
        {busy ? "Memeriksa akun…" : code || destination && destination !== "dashboard" ? "Masuk" : "Masuk ke Dashboard"}
      </button>
      {error ? <Alert id="authMessage" className="auth-message error" variant="destructive">{error}</Alert>
        : <div id="authMessage" className="auth-message" role="status">
          {busy ? "Sedang memeriksa akun…" : prompt}
        </div>}
    </form>
  );
}

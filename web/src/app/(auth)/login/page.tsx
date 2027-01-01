import { redirect } from "next/navigation";
import localFont from "next/font/local";
import { LoginVisual } from "@/features/auth/login-visual";
import { Icon } from "@/components/icon";
import { currentSession, home } from "@/features/auth/session";
import { LoginForm } from "@/features/auth/login-form";
import { qrCode } from "@/features/host/model";
import { menuFrom } from "@/lib/navigation";
import { configuration } from "@/lib/supabase/config";
import "@/styles/login.css";

const inter = localFont({ src: "../../../features/auth/inter.woff2", weight: "100 900", display: "swap" });

export default async function Login({ searchParams }: PageProps<"/login">) {
  const session = await currentSession();
  const params = await searchParams;
  const code = qrCode(params.k);
  if (session) redirect(code && session.role === "host" ? `/host?k=${code}` : home(session));
  const settings = configuration();
  const destination = typeof params.next === "string" ? menuFrom(params.next) : undefined;
  return (
    <section id="auth-screen" className={`auth-screen ${inter.className}`} aria-label="Masuk ke Flocktow">
      <aside className="auth-hero">
        <div className="auth-brand">
          <span className="auth-mark" aria-hidden="true" />
          <div>Flocktow.<small>Business Dashboard</small></div>
        </div>
        <div className="auth-copy">
          <h2>Bisnis lebih terarah.<br /><em>Keputusan lebih cerdas.</em></h2>
          <p>Pantau penjualan, stok, pengeluaran, keuangan, dan aktivitas host dalam satu tempat.</p>
        </div>
        <LoginVisual />
      </aside>
      <main className="auth-panel">
        <div className="auth-card">
          <div className="auth-eyebrow">Selamat datang kembali</div>
          <h1>Masuk ke Flocktow</h1>
          <p className="auth-desc">Gunakan email dan kata sandi akun Anda.</p>
          <LoginForm loggedOut={params.logout === "1"} destination={destination} demo={settings.mode === "demo"} code={code} />
          <p className="auth-note">Belum memiliki akun? Hubungi pengelola Flocktow.</p>
          <div className="auth-support">
            <Icon name="lock" /> Jangan bagikan kata sandi Anda kepada siapa pun.
          </div>
        </div>
      </main>
    </section>
  );
}

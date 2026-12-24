import { redirect } from "next/navigation";
import { currentSession } from "@/features/auth/session";
import { LoginForm } from "@/features/auth/login-form";
import { menuFrom } from "@/lib/navigation";
import { configuration } from "@/lib/supabase/config";

export default async function Login({ searchParams }: PageProps<"/login">) {
  if (await currentSession()) redirect("/dashboard");
  const settings = configuration();
  const cloud = settings.mode === "supabase" && settings.target === "cloud";
  const params = await searchParams;
  const destination = typeof params.next === "string" ? menuFrom(params.next) : undefined;
  return (
    <section id="auth-screen" className="auth-screen" aria-label="Login Flocktow">
      <aside className="auth-hero">
        <div className="auth-brand">
          <span className="auth-mark">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <path d="M3 17 9 11l4 4 8-9M3 3v18h18" />
            </svg>
          </span>
          <div>Flocktow.<small>Business Dashboard</small></div>
        </div>
        <div>
          <h2>Bisnis lebih terarah.<br /><em>Keputusan lebih cerdas.</em></h2>
          <p>Kelola penjualan, persediaan, operasional, keuangan, hingga aktivitas host dalam satu dashboard bisnis.</p>
          <div className="auth-sparkline" aria-hidden="true" />
        </div>
        <div className="auth-foot"><span className="auth-dot" /> Workspace privat · Login menggunakan Supabase Auth</div>
      </aside>
      <main className="auth-panel">
        <div className="auth-card">
          <div className="auth-eyebrow">Selamat datang kembali</div>
          <h1>Masuk ke Flocktow</h1>
          <p className="auth-desc">Gunakan email dan password akun yang telah dibuat oleh administrator di Supabase.</p>
          <LoginForm loggedOut={params.logout === "1"} destination={destination} />
          <p className="auth-note">Tidak ada pendaftaran publik. Hubungi administrator jika belum memiliki akun. {cloud
            ? <>Data Stok memakai Supabase Cloud. Dashboard dan modul pendukung masih <strong>Mode Demo lokal</strong>.</>
            : <>Data transaksi masih <strong>Mode Demo lokal</strong>, bukan database Supabase.</>}</p>
          <div className="auth-support">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
              <rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" />
            </svg> Akses akun diverifikasi oleh Supabase Authentication.
          </div>
        </div>
      </main>
    </section>
  );
}

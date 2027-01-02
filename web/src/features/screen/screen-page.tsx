"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { ThemeToggle } from "@/components/theme-toggle";
import { Alert } from "@/components/ui/alert";
import { useLogout } from "@/features/auth/use-logout";
import { useSessionSync } from "@/features/auth/use-session-sync";
import { codeTiming, screenView, secondsLeft, type ScreenView } from "./model";

// Not a live region: a screen reader must not announce every second.
function Countdown({ view }: { view: Extract<ScreenView, { kind: "code" }> }) {
  const [tick, setTick] = useState({ view, left: secondsLeft(view.serverTime, 0) });
  useEffect(() => {
    const received = performance.now();
    const timer = window.setInterval(() => setTick({ view, left: secondsLeft(view.serverTime, performance.now() - received) }), 250);
    return () => window.clearInterval(timer);
  }, [view]);
  const left = tick.view === view ? tick.left : secondsLeft(view.serverTime, 0);
  return <strong className="screen-countdown">00:{String(left).padStart(2, "0")}</strong>;
}

// A studio device should not sleep while it shows the code.
function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined, active = true;
    const request = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock?.request("screen").then(value => { if (active) lock = value; else void value.release(); }).catch(() => {});
    };
    request();
    document.addEventListener("visibilitychange", request);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", request);
      void lock?.release();
    };
  }, []);
}

// Fetched instead of a page refresh: a lost connection must never replace the
// kiosk with the browser's offline page.
function useStudioCode(initial: ScreenView) {
  const [view, setView] = useState(initial);
  const [expired, setExpired] = useState<ScreenView>();
  useEffect(() => {
    if (view.kind !== "code") return;
    const timer = window.setTimeout(() => setExpired(view), codeTiming(view.serverTime).stale);
    return () => window.clearTimeout(timer);
  }, [view]);
  useEffect(() => {
    let active = true, loading = false, timer = 0;
    async function load() {
      window.clearTimeout(timer);
      if (loading) return;
      loading = true;
      const next = await fetch("/layar/kode", { cache: "no-store", signal: AbortSignal.timeout(10_000) })
        .then(async response => screenView.parse(await response.json())).catch(() => undefined);
      loading = false;
      if (!active) return;
      if (next && next.kind !== "failed") setView(next);
      else timer = window.setTimeout(load, 5_000);
    }
    // A closed screen keeps asking, so a passing server problem repairs itself.
    timer = window.setTimeout(load, view.kind === "code" ? codeTiming(view.serverTime).next : view.kind === "failed" ? 5_000 : 30_000);
    const wake = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    return () => {
      active = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
    };
  }, [view]);
  return { view, fresh: expired !== view };
}

export function ScreenPage({ initial }: { initial: ScreenView }) {
  const { view, fresh } = useStudioCode(initial);
  const logout = useLogout();
  useSessionSync();
  useWakeLock();

  return <div className="screen">
    <header className="between">
      <div className="brand">
        <span className="brand-symbol" aria-hidden="true" />
        <div><strong>Flocktow<span className="screen-dot">.</span></strong><span>Layar Studio</span></div>
      </div>
      <div className="flex">
        <ThemeToggle />
        <button type="button" className="iconbtn" title="Keluar" aria-label="Keluar" onClick={logout}><Icon name="logout" /></button>
      </div>
    </header>
    <main>
      {view.kind === "code" ? <section className="card screen-card">
        <div><h1>{view.business}</h1><p className="muted">{view.screen}</p></div>
        {fresh ? <svg className="screen-qr" viewBox={`-4 -4 ${view.size + 8} ${view.size + 8}`} role="img"
          aria-label="Kode QR untuk check-in dan check-out" shapeRendering="crispEdges">
          <rect x="-4" y="-4" width={view.size + 8} height={view.size + 8} fill="#fff" />
          <path d={view.path} fill="#000" />
        </svg> : <div className="screen-qr waiting" role="status">Menghubungkan kembali. Kode lama disembunyikan.</div>}
        <p className="screen-help">Scan QR dengan kamera ponsel, lalu tekan Check-in atau Check-out.</p>
        <p className="muted small">Kode berganti setiap 30 detik{fresh && <> (<Countdown view={view} />)</>}</p>
      </section> : <section className="card panel"><Alert variant="destructive">{view.message}</Alert></section>}
    </main>
  </div>;
}

"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { createScene } from "./scene";

const modes = [
  ["Wave", "M2 7q2-4 5 0t5 0t5 0t5 0M2 12q2-4 5 0t5 0t5 0t5 0M2 17q2-4 5 0t5 0t5 0t5 0"],
  ["Bars", "M3 20V11h4v9zM10 20V4h4v16zM17 20V8h4v12z"],
  ["Galaxy", "M19 20c7-5 2-16-6-14-8 2-7 10-1 10 5 0 5-8 0-8C4 8 5 19 13 19M5 4C1 7 1 13 3 16"],
] as const;

export function LoginVisual() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const meter = useRef<HTMLElement>(null);
  const [enabled, setEnabled] = useState(true);
  const [mode, setMode] = useState(0);
  const bars = modes[mode][0] === "Bars";
  const [auto, setAuto] = useState(false);
  const [paused, setPaused] = useState(true);
  const [failed, setFailed] = useState(false);
  const scene = useRef<ReturnType<typeof createScene> | null>(null);
  const elapsed = useRef(0);

  useEffect(() => {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    function preference() {
      setPaused(reduced.matches);
      if (reduced.matches) setAuto(false);
    }
    preference();
    reduced.addEventListener("change", preference);
    return () => reduced.removeEventListener("change", preference);
  }, []);

  useEffect(() => {
    if (!enabled || failed) return;
    const surface = canvas.current!;
    const hero = surface.parentElement!;
    function move(event: PointerEvent) {
      const box = hero.getBoundingClientRect();
      scene.current?.point(2 * (event.clientX - box.x) / box.width - 1, 2 * (event.clientY - box.y) / box.height - 1);
    }
    function leave() { scene.current?.point(0, 0); }
    function lost() { setFailed(true); }
    try {
      scene.current = createScene(surface);
    } catch {
      queueMicrotask(() => setFailed(true));
      return;
    }
    surface.addEventListener("contextlost", lost);
    hero.addEventListener("pointermove", move);
    hero.addEventListener("pointerleave", leave);
    return () => {
      surface.removeEventListener("contextlost", lost);
      hero.removeEventListener("pointermove", move);
      hero.removeEventListener("pointerleave", leave);
      scene.current = null;
    };
  }, [enabled, failed]);

  useEffect(() => {
    const view = scene.current;
    if (!enabled || !view || failed) return;
    let frame = 0, last: number | undefined;
    function draw(delta: number) {
      try {
        view!.draw(modes[mode][0], delta);
      } catch {
        setFailed(true);
      }
    }
    function tick(now: number) {
      const delta = now - (last ?? now);
      last ??= now;
      // Bars follow the display clock. Keep the heavier particle scenes capped.
      if (delta > 0 && (bars || delta >= 1000 / 36)) {
        last = now;
        if (auto) {
          elapsed.current += delta;
          if (elapsed.current >= 8000) {
            elapsed.current %= 8000;
            setMode((mode + 1) % modes.length);
          }
          if (meter.current) meter.current.style.transform = `scaleX(${elapsed.current / 8000})`;
        }
        draw(Math.min(delta, bars ? 50 : 60) / 1000);
      }
      frame = requestAnimationFrame(tick);
    }
    function resume() {
      cancelAnimationFrame(frame);
      last = undefined;
      if (!document.hidden && !paused) frame = requestAnimationFrame(tick);
    }
    const observer = new ResizeObserver(() => draw(0));
    observer.observe(canvas.current!);
    document.addEventListener("visibilitychange", resume);
    resume();
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", resume);
      cancelAnimationFrame(frame);
    };
  }, [auto, bars, enabled, failed, mode, paused]);

  function cycle(enabled: boolean) {
    elapsed.current = 0;
    meter.current!.style.transform = "scaleX(0)";
    setAuto(enabled);
    if (enabled) setPaused(false);
  }
  function select(index: number) {
    cycle(false);
    setMode(index);
  }
  const motion = paused ? "Putar animasi" : "Jeda animasi";
  if (failed) return <div className="auth-art auth-static" aria-hidden="true" />;
  return <>
    {enabled && <canvas ref={canvas} className={bars ? "auth-art auth-bars" : "auth-art"} aria-hidden="true" />}
    {enabled && <button type="button" className="auth-cycle" aria-pressed={auto} title="Ganti animasi setiap 8 detik"
      aria-label="Auto: ganti animasi setiap 8 detik" onClick={() => cycle(!auto)}>
      <Icon name={auto ? "check" : "refresh-cw"} size={16} />Auto<b ref={meter} />
    </button>}
    <button type="button" className="auth-switch" role="switch" aria-label="Animasi" aria-checked={enabled}
      title={enabled ? "Matikan animasi" : "Nyalakan animasi"} onClick={() => {
        if (enabled) cycle(false);
        setEnabled(!enabled);
      }}>
      <Icon name={enabled ? "toggle-on" : "toggle-off"} size={36} />
    </button>
    {enabled && <div className="auth-choices" role="group" aria-label="Pilih animasi" onKeyDown={event => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const index = event.key === "ArrowRight" ? (mode + 1) % modes.length
        : event.key === "ArrowLeft" ? (mode + modes.length - 1) % modes.length
        : /^[1-3]$/.test(event.key) ? Number(event.key) - 1 : -1;
      if (index < 0) return;
      event.preventDefault();
      select(index);
      event.currentTarget.querySelectorAll("button")[index].focus();
    }}>
      {modes.map(([name, path], i) => <button key={name} type="button" aria-pressed={mode === i}
        aria-keyshortcuts={String(i + 1)} title={`${i + 1} · ${name}`} onClick={() => select(i)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path} /></svg>{name}
      </button>)}
    </div>}
    {enabled && <button type="button" className="auth-motion" aria-label={motion} title={motion} onClick={() => setPaused(!paused)}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <path d={paused ? "M4 2l10 6-10 6z" : "M4 2h3v12H4zM9 2h3v12H9z"} />
      </svg>
    </button>}
  </>;
}

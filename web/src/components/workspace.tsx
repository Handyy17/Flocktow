"use client";

import { createContext, Fragment, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { z } from "zod";
import {
  campaignSchema, dashboardSchema, getRange, metrics, periods,
  type Campaign, type DashboardData, type Metrics, type Period, type Range,
} from "@/features/dashboard/model";
import { today } from "@/lib/format";
import { menuFrom } from "@/lib/navigation";
import { storageKeys, parseStored, stored } from "@/lib/storage";
import type { Account } from "@/features/auth/session";

type Workspace = {
  email: string;
  demo: boolean;
  data: DashboardData;
  stats: Metrics;
  currentDay: string;
  light: boolean;
  period: Period;
  setPeriod: (period: Period) => void;
  setDates: (value: Range) => void;
  toggleTheme: () => void;
  saveCampaigns: (value: Campaign[]) => boolean;
  reset: () => void;
  toast: (text: string, error?: boolean) => void;
};

const Context = createContext<Workspace | null>(null);
export function useWorkspace() {
  const workspace = useContext(Context);
  if (!workspace) throw new Error("Workspace belum siap.");
  return workspace;
}

function subscribe(change: () => void) {
  window.addEventListener("storage", change);
  window.addEventListener("flocktow-change", change);
  return () => {
    window.removeEventListener("storage", change);
    window.removeEventListener("flocktow-change", change);
  };
}

function useStored(key: string) {
  return useSyncExternalStore(subscribe, () => stored(key), () => null);
}

const datePair = z.tuple([z.iso.date(), z.iso.date()]).refine(([a, b]) => a <= b);
const defaults: Range = ["2026-11-01", "2026-11-30"];
type Message = { id: string; text: string; error: boolean };

export function WorkspaceProvider({ account, initial, day, children }: {
  account: Account; initial: DashboardData; day: string; children: ReactNode;
}) {
  const keys = storageKeys(account.id);
  const light = useStored(keys.theme) === "light";
  const selected = useStored(keys.period);
  const period = selected && Object.hasOwn(periods, selected) ? selected as Period : "latest";
  const currentDay = useSyncExternalStore(subscribe, () => today(), () => day);
  const raw = useStored(keys.demo);
  const campaigns = useStored(keys.campaigns);
  const dates = useStored(keys.dates);
  const data = useMemo(() => {
    const records = dashboardSchema.safeParse(parseStored(raw)).data ?? initial;
    const saved = campaignSchema.array().safeParse(parseStored(campaigns)).data;
    return saved ? { ...records, campaigns: saved } : records;
  }, [initial, raw, campaigns]);
  const stats = useMemo(() => {
    const custom = datePair.safeParse(parseStored(dates)).data ?? defaults;
    return metrics(data, getRange(data, period, currentDay, custom));
  }, [currentDay, data, dates, period]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [resetVersion, setResetVersion] = useState(0);
  const toast = useCallback((text: string, error = false) => {
    const id = crypto.randomUUID();
    setMessages(list => [...list, { text, error, id }]);
    setTimeout(() => setMessages(list => list.filter(item => item.id !== id)), 4100);
  }, []);

  useEffect(() => {
    // Read the preference at hydration too, before the store's first update.
    document.body.classList.toggle("light", stored(keys.theme) === "light");
  }, [light, keys.theme]);

  useEffect(() => {
    const handleHash = () => {
      const slug = menuFrom(location.hash);
      if (slug && location.pathname !== `/${slug}`) location.replace(`/${slug}`);
    };
    handleHash();
    const frame = requestAnimationFrame(() => {
      if (new URLSearchParams(location.search).get("welcome") === "1") {
        history.replaceState(history.state, "", location.pathname);
        toast("Login berhasil. Selamat datang di Flocktow.");
      }
    });
    window.addEventListener("hashchange", handleHash);
    const channel = new BroadcastChannel("flocktow-auth");
    channel.onmessage = () => location.reload();
    const restored = (event: PageTransitionEvent) => { if (event.persisted) location.reload(); };
    window.addEventListener("pageshow", restored);
    return () => {
      channel.close();
      window.removeEventListener("pageshow", restored);
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", handleHash);
    };
  }, [toast]);

  function write(key: string, value: string | null) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
      window.dispatchEvent(new Event("flocktow-change"));
      return true;
    } catch {
      toast("Penyimpanan lokal penuh atau dinonaktifkan.", true);
      return false;
    }
  }

  function reset() {
    if (!confirm("Reset seluruh data demo? Semua perubahan data DEMO lokal akan hilang. Data Stok Supabase tidak akan dihapus.")) return;
    if (write(keys.demo, null) && write(keys.campaigns, null) && write(keys.dates, null) && write(keys.period, "latest")) {
      setResetVersion(version => version + 1);
      toast("Seluruh data demo dipulihkan.");
    }
  }

  return (
    <Context.Provider value={{
      email: account.email, demo: account.id === "synthetic", data, stats, currentDay, light, period, toast, reset,
      toggleTheme: () => write(keys.theme, light ? "dark" : "light"),
      setPeriod: value => write(keys.period, value),
      setDates: value => {
        if (datePair.safeParse(value).success) write(keys.dates, JSON.stringify(value));
        else toast("Tanggal awal tidak boleh melebihi tanggal akhir.", true);
      },
      saveCampaigns: value => write(keys.campaigns, JSON.stringify(value)),
    }}>
      <Fragment key={resetVersion}>{children}</Fragment>
      <div className="toastbox" id="toastbox" aria-live="polite">
        {messages.map(m => <div className={`toast${m.error ? " err" : ""}`} key={m.id}>{m.text}</div>)}
      </div>
    </Context.Provider>
  );
}

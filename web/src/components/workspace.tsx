"use client";

import { createContext, Fragment, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { z } from "zod";
import {
  campaignSchema, dashboardSchema, getRange, metrics, periods,
  type Campaign, type DashboardData, type Metrics, type Period, type Range,
} from "@/features/dashboard/model";
import { today } from "@/lib/format";
import { menuFrom } from "@/lib/navigation";
import { notify } from "@/lib/notifications";
import { demoAccount, storageKeys, parseStored, stored } from "@/lib/storage";
import type { Account } from "@/features/auth/session";
import { useSessionSync } from "@/features/auth/use-session-sync";
import { store, subscribe, useStored } from "./preferences";

type Workspace = {
  email: string;
  demo: boolean;
  data: DashboardData;
  demoStats?: Metrics;
  custom: Range;
  campaigns: Campaign[];
  currentDay: string;
  period: Period;
  setPeriod: (period: Period) => void;
  setDates: (value: Range) => void;
  saveCampaigns: (value: Campaign[] | ((current: Campaign[]) => Campaign[])) => boolean;
  reset: () => void;
};

const Context = createContext<Workspace | null>(null);
export function useWorkspace() {
  const workspace = useContext(Context);
  if (!workspace) throw new Error("Workspace belum siap.");
  return workspace;
}

const datePair = z.tuple([z.iso.date(), z.iso.date()]).refine(([a, b]) => a <= b);
const campaignList = campaignSchema.array();
const defaults: Range = ["2026-11-01", "2026-11-30"];

export function WorkspaceProvider({ account, initial, day, children }: {
  account: Account; initial: DashboardData; day: string; children: ReactNode;
}) {
  const keys = storageKeys(account.id);
  const demo = demoAccount(account.id);
  const selected = useStored(keys.period);
  const period = selected && Object.hasOwn(periods, selected) ? selected as Period : "latest";
  const currentDay = useSyncExternalStore(subscribe, () => today(), () => day);
  const raw = useStored(keys.demo);
  const campaigns = useStored(keys.campaigns);
  const dates = useStored(keys.dates);
  const data = useMemo(() => {
    const records = demo ? dashboardSchema.safeParse(parseStored(raw)).data ?? initial : initial;
    const saved = campaignList.safeParse(parseStored(campaigns)).data;
    return saved ? { ...records, campaigns: saved } : records;
  }, [demo, initial, raw, campaigns]);
  const custom = useMemo(() => datePair.safeParse(parseStored(dates)).data ?? defaults, [dates]);
  const demoRange = useMemo(() => getRange(data, period, currentDay, custom), [data, period, currentDay, custom]);
  const demoStats = useMemo(() => demo ? metrics(data, demoRange) : undefined, [demo, data, demoRange]);
  // Keep the original campaign period independent of the business book.
  const visibleCampaigns = useMemo(() => data.campaigns.filter(c => c.start <= demoRange[1] && c.end >= demoRange[0]),
    [data.campaigns, demoRange]);
  const [resetVersion, setResetVersion] = useState(0);

  useSessionSync();
  useEffect(() => {
    const handleHash = () => {
      const slug = menuFrom(location.hash);
      if (slug && location.pathname !== `/${slug}`) location.replace(`/${slug}`);
    };
    handleHash();
    const frame = requestAnimationFrame(() => {
      if (new URLSearchParams(location.search).get("welcome") === "1") {
        history.replaceState(history.state, "", location.pathname);
        notify.success("Selamat datang di Flocktow.");
      }
    });
    window.addEventListener("hashchange", handleHash);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", handleHash);
    };
  }, []);

  function reset() {
    if (!demo) return;
    if (store(keys.demo, null) && store(keys.campaigns, null) && store(keys.dates, null) && store(keys.period, "latest")) {
      setResetVersion(version => version + 1);
      notify.success("Data contoh sudah dipulihkan.");
    }
  }

  return (
    <Context.Provider value={{
      email: account.email, demo, data, demoStats, custom, campaigns: visibleCampaigns, currentDay, period, reset,
      setPeriod: value => store(keys.period, value),
      setDates: value => {
        if (datePair.safeParse(value).success) store(keys.dates, JSON.stringify(value));
        else notify.warning("Tanggal awal tidak boleh melebihi tanggal akhir.");
      },
      saveCampaigns: value => {
        if (typeof value === "function") {
          const snapshot = campaignList.safeParse(parseStored(stored(keys.campaigns))).data
            ?? (demo ? dashboardSchema.safeParse(parseStored(stored(keys.demo))).data?.campaigns : undefined) ?? initial.campaigns;
          value = value(snapshot);
        }
        return store(keys.campaigns, JSON.stringify(value));
      },
    }}>
      <Fragment key={resetVersion}>{children}</Fragment>
    </Context.Provider>
  );
}

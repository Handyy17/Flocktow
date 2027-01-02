"use client";

import { useServerTime } from "@/features/attendance/use-server-time";
import { clockText } from "./model";

// Ticks by itself, so a running second never renders the page around it again.
// The role keeps screen readers from announcing every change.
export function Elapsed({ since, serverTime }: { since: string; serverTime: number }) {
  const now = useServerTime(serverTime, 1_000);
  return <span className="num" role="timer">{clockText(now - Date.parse(since))}</span>;
}

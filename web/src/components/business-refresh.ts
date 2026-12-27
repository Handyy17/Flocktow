"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

const sources = ["assets", "expenses", "attendance", "sales", "stock"] as const;
let sender: string | undefined;

// The Server Action already refreshes the writing tab. Send only an
// invalidation signal; every other tab rereads with its own authenticated JWT.
export function businessChanged(source: typeof sources[number]) {
  sender ??= crypto.randomUUID();
  const channel = new BroadcastChannel(`flocktow-${source}`);
  channel.postMessage(sender);
  channel.close();
}

export function useBusinessRefresh(enabled: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    const refresh = () => {
      cancelAnimationFrame(frame);
      if (document.visibilityState === "visible") frame = requestAnimationFrame(() => router.refresh());
    };
    const channels = sources.map(source => new BroadcastChannel(`flocktow-${source}`));
    for (const channel of channels) channel.onmessage = event => { if (event.data !== sender) refresh(); };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      cancelAnimationFrame(frame);
      for (const channel of channels) channel.close();
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [enabled, router]);
}

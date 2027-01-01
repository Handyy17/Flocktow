"use client";

import { useEffect } from "react";

// After a sign-in or sign-out in another tab, or a return through the browser
// history, never keep showing what the previous account could see.
export function useSessionSync() {
  useEffect(() => {
    const channel = new BroadcastChannel("flocktow-auth");
    channel.onmessage = () => location.reload();
    const restored = (event: PageTransitionEvent) => { if (event.persisted) location.reload(); };
    window.addEventListener("pageshow", restored);
    return () => {
      channel.close();
      window.removeEventListener("pageshow", restored);
    };
  }, []);
}

"use client";

import { useEffect, useState } from "react";

// The phone clock may be wrong. Count elapsed time from the latest server
// render, including after returning to the tab or changing the business day.
export function useServerTime(serverTime: number) {
  const [now, setNow] = useState(serverTime);
  useEffect(() => {
    const start = performance.now();
    const tick = () => setNow(serverTime + performance.now() - start);
    const first = requestAnimationFrame(tick);
    const timer = window.setInterval(tick, 30_000);
    return () => {
      cancelAnimationFrame(first);
      window.clearInterval(timer);
    };
  }, [serverTime]);
  return now;
}

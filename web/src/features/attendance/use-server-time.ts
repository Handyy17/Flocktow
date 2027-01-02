"use client";

import { useEffect, useState } from "react";

// When the latest server time reached this page. A timer that appears later,
// for example in another tab, has to count from that same moment.
let received = { serverTime: 0, at: 0 };

// The phone clock may be wrong. Count elapsed time from the latest server
// render, including after returning to the tab or changing the business day.
export function useServerTime(serverTime: number, every = 30_000) {
  const [now, setNow] = useState(serverTime);
  useEffect(() => {
    if (received.serverTime !== serverTime) received = { serverTime, at: performance.now() };
    const { at } = received;
    const tick = () => setNow(serverTime + performance.now() - at);
    const first = requestAnimationFrame(tick);
    const timer = window.setInterval(tick, every);
    return () => {
      cancelAnimationFrame(first);
      window.clearInterval(timer);
    };
  }, [serverTime, every]);
  return now;
}

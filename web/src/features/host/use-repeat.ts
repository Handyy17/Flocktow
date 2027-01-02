"use client";

import { useCallback, useRef } from "react";

// `final` means the database answered, so the next attempt is a new request.
export type Answer = { error?: string; code?: string; final: boolean };
const offline: Answer = { error: "Belum ada jawaban dari server. Periksa koneksi internet, lalu coba lagi.", final: false };

// A retry after a lost answer repeats the same request instead of writing twice.
export function useRepeat() {
  const requests = useRef(new Map<string, string>());
  return useCallback(async (key: string, send: (request: string) => Promise<Answer>) => {
    const request = requests.current.get(key) ?? crypto.randomUUID();
    requests.current.set(key, request);
    const answer = await send(request).catch(() => offline);
    if (answer.final) requests.current.delete(key);
    return answer;
  }, []);
}
export type Repeat = ReturnType<typeof useRepeat>;

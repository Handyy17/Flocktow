"use client";

import { useEffect, useSyncExternalStore } from "react";
import { notify } from "@/lib/notifications";
import { stored, themeKey } from "@/lib/storage";

export function subscribe(change: () => void) {
  window.addEventListener("storage", change);
  window.addEventListener("flocktow-change", change);
  return () => {
    window.removeEventListener("storage", change);
    window.removeEventListener("flocktow-change", change);
  };
}

export function useStored(key: string) {
  return useSyncExternalStore(subscribe, () => stored(key), () => null);
}

export function store(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    window.dispatchEvent(new Event("flocktow-change"));
    return true;
  } catch {
    notify.error("Perubahan belum tersimpan. Periksa ruang penyimpanan dan izin browser Anda.");
    return false;
  }
}

export function useTheme() {
  const light = useStored(themeKey) === "light";
  useEffect(() => {
    // Read the preference at hydration too, before the store's first update.
    document.body.classList.toggle("light", stored(themeKey) === "light");
  }, [light]);
  return { light, toggle: () => store(themeKey, light ? "dark" : "light") };
}

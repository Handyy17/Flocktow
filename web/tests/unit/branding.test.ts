import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import { configuredLogo, defaultLogo, logoBackground } from "../../src/lib/branding/logo";
import symbols from "../../src/lib/branding/material-symbols.json";
import { menus } from "../../src/lib/navigation";

describe("Logo Flocktow", () => {
  it("menghasilkan WebP kecil dari IMG_1067.PNG meski gambar aslinya berformat JPEG", async () => {
    expect(defaultLogo).toBe("IMG_1067.PNG");
    const css = await logoBackground(undefined);
    const match = css.match(/url\(data:image\/webp;base64,([\w+/=]+)\)/);
    expect(match).toBeTruthy();
    const bytes = Buffer.from(match![1], "base64");
    expect(await sharp(bytes).metadata()).toMatchObject({ format: "webp", width: 144, height: 144 });
    expect(css).toBe(await logoBackground(defaultLogo));
  });

  it("memilih satu dari empat logo melalui konfigurasi server", async () => {
    const files = ["IMG_1066.PNG", defaultLogo, "IMG_1068.JPG.jpeg", "IMG_1070.JPG.jpeg"];
    const logos = await Promise.all(files.map(logoBackground));
    expect(new Set(logos).size).toBe(4);
    vi.stubEnv("FLOCKTOW_LOGO_FILE", files[2]);
    try {
      expect(await configuredLogo()).toBe(logos[2]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("kembali ke default untuk nama kosong, tidak tersedia, URL dan path", async () => {
    const fallback = await logoBackground(defaultLogo);
    for (const file of ["  ", "hilang.jpg", "img_1066.png", "../logo/IMG_1066.PNG", "..\\logo\\IMG_1066.PNG",
      "https://example.invalid/x.png", "data:image/svg+xml,<svg/>", ".env.local"]) {
      expect(await logoBackground(file)).toBe(fallback);
    }
  });
});

describe("Material Symbols lokal", () => {
  it("mengisi semua slot lama, termasuk 11 ikon yang dahulu kosong", () => {
    for (const name of ["upload", "download", "repeat", "scan-line", "plus", "menu", "x", "check", "arrow-right", "trending-up", "activity"]) {
      expect(symbols).toHaveProperty(name);
    }
    for (const d of Object.values(symbols)) expect(d).toMatch(/^[Mm][MmLlHhVvCcSsQqTtAaZz0-9., -]+$/);
  });

  it("mengikuti tujuh ikon menu pada referensi Material Symbols", () => {
    expect(menus.map(([, , name]) => name)).toEqual([
      "layout-dashboard", "shopping-cart", "work", "pie-chart", "inventory", "wallet", "calendar-check",
    ]);
    expect(new Set(menus.map(([, , name]) => symbols[name])).size).toBe(7);
  });
});

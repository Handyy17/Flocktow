import "server-only";
import { headers } from "next/headers";
import { encode } from "uqr";
import { z } from "zod";
import type { Client } from "@/features/inventory/queries";
import { qrCode } from "@/features/host/model";
import { applicationOrigin } from "@/lib/supabase/config";
import { qrPath, screenClosed, type ScreenView } from "./model";

const rows = z.array(z.object({
  screen_name: z.string(), business_name: z.string(), code: z.string().refine(value => !!qrCode(value)), server_time: z.iso.datetime({ offset: true }),
})).length(1);

// The QR is drawn here, so the page needs no QR library.
export async function screenCode(client: Client): Promise<ScreenView> {
  try {
    const { data, error } = await client.rpc("flocktow_studio_display");
    if (error?.code === "42501") return screenClosed;
    const row = rows.parse(data)[0];
    const origin = applicationOrigin((await headers()).get("host"));
    if (!origin) throw Error("Alamat aplikasi tidak dikenal.");
    const qr = encode(`${origin}/host?k=${row.code}`, { ecc: "M", border: 0 });
    return { kind: "code", screen: row.screen_name, business: row.business_name, size: qr.size, path: qrPath(qr.data),
      serverTime: Date.parse(row.server_time) };
  } catch {
    return { kind: "failed", message: "Kode QR belum dapat dibuat. Periksa koneksi internet perangkat ini." };
  }
}

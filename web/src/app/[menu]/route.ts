import { notFound, redirect } from "next/navigation";
import { currentSession, home } from "@/features/auth/session";
import { legacyPreview } from "@/features/preview/legacy";
import { menus } from "@/lib/navigation";
import { demoAccount } from "@/lib/storage";

export async function GET(_request: Request, context: RouteContext<"/[menu]">) {
  const { menu } = await context.params;
  const session = await currentSession();
  const slug =
    menu === "pratinjau-impor"
      ? "penjualan"
      : menu === "pratinjau-operasional" ? "operasional"
      : menu === "pratinjau-investasi" ? "investasi"
      : menu === "pratinjau-keuangan" ? "keuangan"
      : menu === "pratinjau-absensi" ? "absensi"
      : menus.find(([id]) => id === menu)?.[0];
  if (!slug || slug === "dashboard" || slug === "stok") notFound();
  if (!session) redirect(`/login?next=${slug}`);
  if (session.role !== "owner") redirect(home(session));
  if (slug !== "penjualan" && !demoAccount(session.account.id)) notFound();
  try {
    return await legacyPreview(slug, session.account);
  } catch (error) {
    console.error("Pratinjau lokal gagal:", error);
    return new Response(
      "Pratinjau belum tersedia. Coba lagi atau hubungi pengelola Flocktow.",
      { status: 503 },
    );
  }
}

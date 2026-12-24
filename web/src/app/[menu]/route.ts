import { notFound, redirect } from "next/navigation";
import { currentSession } from "@/features/auth/session";
import { legacyPreview } from "@/features/preview/legacy";
import { menus } from "@/lib/navigation";

export async function GET(_request: Request, context: RouteContext<"/[menu]">) {
  const { menu } = await context.params;
  const slug =
    menu === "pratinjau-impor"
      ? "penjualan"
      : menus.find(([id]) => id === menu)?.[0];
  if (!slug || slug === "dashboard" || slug === "stok") notFound();
  const session = await currentSession();
  if (!session) redirect(`/login?next=${slug}`);
  try {
    return await legacyPreview(slug, session.account);
  } catch (error) {
    console.error("Pratinjau lokal gagal:", error);
    return new Response(
      "Pratinjau belum tersedia. Periksa berkas HTML acuan Tahap 0.",
      { status: 503 },
    );
  }
}

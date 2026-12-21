import { notFound, redirect } from "next/navigation";
import { demoSignedIn } from "@/features/auth/session";
import { legacyPreview } from "@/features/preview/legacy";
import { menus } from "@/lib/navigation";

export async function GET(_request: Request, context: RouteContext<"/[menu]">) {
  const { menu } = await context.params;
  const slug = menus.find(([id]) => id === menu)?.[0];
  if (!slug || slug === "dashboard") notFound();
  if (!(await demoSignedIn())) redirect(`/login?next=${slug}`);
  try {
    return await legacyPreview(slug);
  } catch (error) {
    console.error("Pratinjau lokal gagal:", error);
    return new Response("Pratinjau belum tersedia. Periksa berkas HTML acuan Tahap 0.", { status: 503 });
  }
}

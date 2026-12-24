import { NextResponse, type NextRequest } from "next/server";
import { applicationOrigin, configuration } from "@/lib/supabase/config";
import { sessionClient } from "@/lib/supabase/server";

export async function proxy(request: NextRequest) {
  const settings = configuration();
  if (!applicationOrigin(request.headers.get("host"), settings)) return new NextResponse(null, { status: 404 });
  // The protected layout uses this only to restore the requested menu after login.
  request.headers.set("x-flocktow-path", request.nextUrl.pathname);
  if (settings.mode === "demo" && ["/penjualan", "/operasional"].includes(request.nextUrl.pathname)) {
    const preview = request.nextUrl.clone();
    preview.pathname = request.nextUrl.pathname === "/operasional" ? "/pratinjau-operasional" : "/pratinjau-impor";
    return NextResponse.rewrite(preview);
  }
  let response = NextResponse.next({ request });
  if (settings.mode === "supabase" && request.cookies.getAll().some(c => c.name.startsWith(settings.cookie))) {
    const client = sessionClient(settings, {
      getAll: () => request.cookies.getAll(),
      setAll(values, headers) {
        for (const { name, value } of values) request.cookies.set(name, value);
        const next = NextResponse.next({ request });
        for (const cookie of response.cookies.getAll()) next.cookies.set(cookie);
        for (const { name, value, options } of values) next.cookies.set(name, value, options);
        for (const [key, value] of Object.entries(headers)) next.headers.set(key, value);
        response = next;
      },
    });
    // Refresh first. All protected operations independently verify the user.
    await client.auth.getClaims();
  }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = { matcher: ["/((?!_next/|favicon.ico).*)"] };

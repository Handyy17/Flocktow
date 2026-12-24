import { logout } from "@/features/auth/actions";
import { sameOrigin } from "@/lib/supabase/config";

// The temporary HTML previews submit a native form, outside the React tree.
export async function POST(request: Request) {
  if (!sameOrigin(request.headers)) {
    return new Response(null, { status: 403 });
  }
  await logout();
  return new Response(null, { status: 303, headers: { Location: "/login?logout=1" } });
}

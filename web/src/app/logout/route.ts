import { logoutDemo } from "@/features/auth/actions";

// The temporary HTML previews submit a native form, outside the React tree.
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== `http://${request.headers.get("host")}`) {
    return new Response(null, { status: 403 });
  }
  await logoutDemo();
  return new Response(null, { status: 303, headers: { Location: "/login?logout=1" } });
}

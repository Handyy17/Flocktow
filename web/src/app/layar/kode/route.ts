import { currentSession } from "@/features/auth/session";
import { screenClosed } from "@/features/screen/model";
import { screenCode } from "@/features/screen/queries";

// Polled by the studio screen. The proxy already marks this response private.
export async function GET() {
  const session = await currentSession();
  if (!session?.client || session.role !== "screen") return Response.json(screenClosed, { status: 401 });
  const view = await screenCode(session.client);
  return Response.json(view, { status: view.kind === "code" ? 200 : view.kind === "closed" ? 403 : 503 });
}

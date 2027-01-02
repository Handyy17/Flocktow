import { currentSession } from "@/features/auth/session";
import { latestChange } from "@/features/live/queries";

// Polled by Pantauan Live. It carries no business data, only when something
// last changed; the page itself then rereads with the same login.
export async function GET() {
  const session = await currentSession();
  if (!session?.client || session.role !== "owner") return Response.json({}, { status: 401 });
  const stamp = await latestChange(session.client, session.account.id);
  return stamp ? Response.json({ stamp }) : Response.json({}, { status: 503 });
}

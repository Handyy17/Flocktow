import { importOwner } from "@/features/smart-import/queries";
import { chunk, confirmation } from "@/features/smart-import/schema";
import { sameOrigin } from "@/lib/supabase/config";

const limit = 512 * 1024;
const reject = (status: number) => Response.json({ error: true }, { status });

async function body(request: Request) {
  if (!request.body || Number(request.headers.get("content-length")) > limit)
    return null;
  const reader = request.body.getReader(),
    decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0,
    text = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode()) as unknown;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request.headers)) return reject(403);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    return reject(415);
  const parsed = chunk.safeParse(await body(request));
  if (!parsed.success) return reject(400);
  const { business, session, revision, rows, part, parts, count, files } =
    parsed.data;
  const owner = await importOwner(business);
  if (!owner.client) return reject(owner.status);
  const { data, error } = await owner.client.rpc("flocktow_stage_import", {
    p_business_id: owner.business,
    p_session: session,
    p_revision: revision,
    p_rows: rows,
    p_part: part,
    p_parts: parts,
    p_count: count,
    p_files: files,
  });
  if (error) return reject(error.code === "P0001" ? 409 : 503);
  return Response.json({ committed: data });
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const parsed = confirmation.safeParse({
    business: params.get("business"),
    session: params.get("session"),
    revision: Number(params.get("revision") ?? -1),
  });
  if (!parsed.success) return reject(400);
  const { business, session, revision } = parsed.data;
  const owner = await importOwner(business);
  if (!owner.client) return reject(owner.status);
  const { data, error } = await owner.client
    .from("import_sessions")
    .select("committed_at,changes")
    .eq("business_id", owner.business)
    .eq("id", session)
    .eq("actor", owner.actor)
    .eq("revision", revision)
    .maybeSingle();
  if (error) return reject(503);
  return Response.json({
    committed: !!data?.committed_at,
    changes: data?.changes ?? 0,
  });
}

// POST /api/hcm/requests/[id]/deny — the manager refuses a pending request. No
// balance change; the request becomes `denied`.
import { denyRequest } from "../../../_lib/store";

export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await ctx.params;
  const request = denyRequest(id);
  if (!request) {
    return Response.json({ error: "request not found" }, { status: 404 });
  }
  return Response.json({ request });
}

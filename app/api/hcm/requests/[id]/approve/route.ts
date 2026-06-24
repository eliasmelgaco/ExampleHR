// POST /api/hcm/requests/[id]/approve — the manager commit = the HCM write. This is
// where the lie/conflict/silence triggers fire (decrement on accept; read-back
// then confirms or catches the lie). The caller's pessimistic fresh re-read +
// block happens client-side before this (TRD 5.4); a days≤base backstop lives here.
import { approveRequest } from "../../../_lib/store";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await ctx.params;

  let result;
  try {
    result = await approveRequest(id, req.signal);
  } catch {
    // aborted mid-flight (write no-ack) — nothing committed
    return new Response(null, { status: 499 });
  }

  switch (result.kind) {
    case "accepted":
      return Response.json({
        request: result.request,
        balance: result.balance,
        status: "accepted",
      });
    case "lie":
      return Response.json({
        request: result.request,
        balance: result.claimedBalance,
        status: "accepted",
      });
    case "conflict":
      return Response.json(
        { error: result.reason, status: "rejected" },
        { status: 409 },
      );
    case "not_found":
      return Response.json({ error: "request not found" }, { status: 404 });
    case "bad_request":
      return Response.json({ error: result.message }, { status: 400 });
    default:
      return Response.json({ error: "unexpected result" }, { status: 500 });
  }
}

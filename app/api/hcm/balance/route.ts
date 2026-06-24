// GET /api/hcm/balance?employeeId&locationId&type — authoritative per-cell read.
import { getCell, maybeSilence } from "../_lib/store";
import { isLeaveType } from "../_lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const employeeId = url.searchParams.get("employeeId");
  const locationId = url.searchParams.get("locationId");
  const type = url.searchParams.get("type");

  if (!employeeId || !locationId || !type) {
    return Response.json(
      { error: "employeeId, locationId and type are required" },
      { status: 400 },
    );
  }
  if (!isLeaveType(type)) {
    return Response.json({ error: "invalid leave type" }, { status: 400 });
  }

  const key = { employeeId, locationId, type };

  try {
    await maybeSilence(key, req.signal, 10_000);
  } catch {
    // aborted by the caller (read timeout) — nothing to return
    return new Response(null, { status: 499 });
  }

  const cell = getCell(key);
  if (!cell) {
    return Response.json({ error: "unknown cell" }, { status: 404 });
  }

  return Response.json({
    cell: { employeeId, locationId, type },
    base: cell.base,
    updatedAt: cell.updatedAt,
  });
}

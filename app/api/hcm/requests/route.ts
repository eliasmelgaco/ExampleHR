// POST /api/hcm/requests  — employee submit: create a PENDING request (no balance
//                           change). The HCM write happens later at approve.
// GET  /api/hcm/requests  — list requests (?status=&employeeId=). The manager queue.
import { createRequest, listRequests } from "../_lib/store";
import { isLeaveType, type RequestInput, type RequestStatus } from "../_lib/types";

export const dynamic = "force-dynamic";

const REQUEST_STATUSES: readonly RequestStatus[] = [
  "pending",
  "accepted",
  "denied",
  "rejected",
];

function parseInput(body: unknown): RequestInput | null {
  if (typeof body !== "object" || body === null) return null;
  const b = body as Record<string, unknown>;
  if (typeof b.employeeId !== "string" || typeof b.locationId !== "string") {
    return null;
  }
  if (typeof b.type !== "string" || !isLeaveType(b.type)) return null;
  if (typeof b.days !== "number") return null;
  return {
    employeeId: b.employeeId,
    locationId: b.locationId,
    type: b.type,
    days: b.days,
  };
}

export async function POST(req: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "invalid JSON body" }, { status: 400 });
  }

  const input = parseInput(body);
  if (!input) {
    return Response.json(
      { error: "employeeId, locationId, type and days are required" },
      { status: 400 },
    );
  }

  const result = createRequest(input);
  switch (result.kind) {
    case "created":
      return Response.json({ request: result.request }, { status: 201 });
    case "conflict":
      return Response.json(
        { error: result.reason, status: "rejected" },
        { status: 409 },
      );
    case "bad_request":
      return Response.json({ error: result.message }, { status: 400 });
    default:
      return Response.json({ error: "unexpected result" }, { status: 500 });
  }
}

export function GET(req: Request): Response {
  const url = new URL(req.url);
  const statusParam = url.searchParams.get("status");
  const employeeId = url.searchParams.get("employeeId") ?? undefined;
  const status =
    statusParam && (REQUEST_STATUSES as readonly string[]).includes(statusParam)
      ? (statusParam as RequestStatus)
      : undefined;

  return Response.json({ requests: listRequests({ status, employeeId }) });
}

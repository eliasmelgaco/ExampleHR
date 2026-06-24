// Mock control plane (test/dev driver). NOT part of the real HCM contract — it
// exists so tests and stories can drive the four triggers deterministically and
// seed/reset the in-memory store.
//
//   POST /api/hcm/control  { action: "reset" }
//   POST /api/hcm/control  { action: "arm", cell, behavior, options? }
//   POST /api/hcm/control  { action: "bonus", cell, amount }
//   POST /api/hcm/control  { action: "setBase", cell, base }
//   GET  /api/hcm/control  -> current store state (debug)
import {
  applyBonus,
  armTrigger,
  dumpState,
  resetStore,
  setBase,
} from "../_lib/store";
import {
  isLeaveType,
  type CellKey,
  type TriggerBehavior,
  type TriggerOptions,
} from "../_lib/types";

export const dynamic = "force-dynamic";

export function GET(): Response {
  return Response.json(dumpState());
}

export async function POST(req: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "invalid JSON body" }, { status: 400 });
  }
  if (typeof body !== "object" || body === null) {
    return Response.json({ error: "body must be an object" }, { status: 400 });
  }
  const b = body as Record<string, unknown>;

  switch (b.action) {
    case "reset": {
      resetStore();
      return Response.json({ ok: true, state: dumpState() });
    }
    case "arm": {
      const cell = parseCell(b.cell);
      if (!cell) return badCell();
      if (!isBehavior(b.behavior)) {
        return Response.json(
          { error: "behavior must be lie | conflict | silence" },
          { status: 400 },
        );
      }
      armTrigger(cell, b.behavior, parseOptions(b.options));
      return Response.json({ ok: true, state: dumpState() });
    }
    case "bonus": {
      const cell = parseCell(b.cell);
      if (!cell) return badCell();
      if (typeof b.amount !== "number" || b.amount <= 0) {
        return Response.json(
          { error: "amount must be a positive number" },
          { status: 400 },
        );
      }
      const updated = applyBonus(cell, b.amount);
      if (!updated) return unknownCell();
      return Response.json({ ok: true, cell: updated });
    }
    case "setBase": {
      const cell = parseCell(b.cell);
      if (!cell) return badCell();
      if (typeof b.base !== "number" || b.base < 0) {
        return Response.json(
          { error: "base must be a non-negative number" },
          { status: 400 },
        );
      }
      const updated = setBase(cell, b.base);
      if (!updated) return unknownCell();
      return Response.json({ ok: true, cell: updated });
    }
    default:
      return Response.json(
        { error: "unknown action (reset | arm | bonus | setBase)" },
        { status: 400 },
      );
  }
}

function parseCell(value: unknown): CellKey | null {
  if (typeof value !== "object" || value === null) return null;
  const c = value as Record<string, unknown>;
  if (typeof c.employeeId !== "string" || typeof c.locationId !== "string") {
    return null;
  }
  if (typeof c.type !== "string" || !isLeaveType(c.type)) return null;
  return { employeeId: c.employeeId, locationId: c.locationId, type: c.type };
}

function isBehavior(value: unknown): value is TriggerBehavior {
  return value === "lie" || value === "conflict" || value === "silence";
}

function parseOptions(value: unknown): TriggerOptions {
  if (typeof value !== "object" || value === null) return {};
  const o = value as Record<string, unknown>;
  const options: TriggerOptions = {};
  if (o.reason === "insufficient_balance" || o.reason === "invalid_dimension") {
    options.reason = o.reason;
  }
  if (typeof o.persistBase === "number") options.persistBase = o.persistBase;
  if (typeof o.delayMs === "number") options.delayMs = o.delayMs;
  if (typeof o.sticky === "boolean") options.sticky = o.sticky;
  return options;
}

function badCell(): Response {
  return Response.json(
    { error: "cell must be { employeeId, locationId, type }" },
    { status: 400 },
  );
}

function unknownCell(): Response {
  return Response.json({ error: "unknown cell" }, { status: 404 });
}

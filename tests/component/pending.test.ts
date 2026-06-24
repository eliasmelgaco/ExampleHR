// CT-5 (TRD 6.4): the optimistic reducer on the pending list applies the delta,
// preserves the previous value, and reverts to it on error.
import { describe, it, expect } from "vitest";
import {
  addOptimistic,
  pendingDays,
  pendingForCell,
  removeById,
} from "@/lib/requests/pending";
import type { CellKey, PendingRequest } from "@/lib/hcm/contracts";

const cell: CellKey = { employeeId: "emp-ana", locationId: "us", type: "vacation" };

function make(id: string, days: number): PendingRequest {
  return {
    id,
    employeeId: "emp-ana",
    locationId: "us",
    type: "vacation",
    days,
    status: "pending",
    balAtSubmit: 10,
    createdAt: "2026-06-24T00:00:00.000Z",
  };
}

describe("optimistic reducer over the pending list", () => {
  it("applies the delta, preserves the previous value, reverts on removeById", () => {
    const previous: PendingRequest[] = [];
    const next = addOptimistic(previous, make("r1", 2));

    expect(next).toHaveLength(1);
    expect(previous).toHaveLength(0); // previous untouched — the stored value
    expect(removeById(next, "r1")).toEqual(previous); // reverts to previous
  });

  it("sums only this cell's pending days", () => {
    const list = [make("r1", 2), make("r2", 3)];
    expect(pendingDays(list, cell)).toBe(5);
    expect(pendingForCell(list, cell)).toHaveLength(2);
  });

  it("ignores non-pending requests in the total", () => {
    const list = [make("r1", 2), { ...make("r2", 3), status: "accepted" as const }];
    expect(pendingDays(list, cell)).toBe(2);
  });
});

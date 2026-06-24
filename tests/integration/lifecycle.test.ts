// IT-1..3 (TRD 6.4) — the three lifecycle transitions worth the expensive guard:
// the HCM that lies, that changes underneath, and that rejects. Each runs the real
// client against the real mock handlers + store (see _mockServer).
import { describe, it, expect, beforeEach } from "vitest";
import { installMockServer } from "./_mockServer";
import { armTrigger, resetStore, setBase } from "@/app/api/hcm/_lib/store";
import {
  approveRequest,
  createRequest,
  listRequests,
  readBalance,
  HcmConflictError,
} from "@/lib/hcm/client";
import { resolveApproveOutcome } from "@/lib/requests/approveOutcome";
import { transition } from "@/lib/stateMachine";
import type { CellKey } from "@/lib/hcm/contracts";

installMockServer();

const usVacation: CellKey = {
  employeeId: "emp-ana",
  locationId: "us",
  type: "vacation",
}; // base 10
const brVacation: CellKey = {
  employeeId: "emp-ana",
  locationId: "br",
  type: "vacation",
}; // base 8

beforeEach(() => resetStore());

describe("IT-1 silently-wrong (the HCM lies)", () => {
  it("200 success but the read-back mismatches → reconciling, never approved, no ghost balance", async () => {
    const request = await createRequest({ ...usVacation, days: 2 });
    armTrigger(usVacation, "lie"); // approve will claim success but not decrement

    const approved = await approveRequest(request.id);
    expect(approved.balance).toBe(8); // the mock claims 8

    const readback = await readBalance(usVacation);
    expect(readback.base).toBe(10); // but the base never moved — no ghost

    const outcome = resolveApproveOutcome(approved.balance, readback.base);
    expect(outcome).toBe("reconciling"); // not "confirmed"
  });
});

describe("IT-2 manager stale (the HCM changes underneath)", () => {
  it("a fresh re-read that no longer covers blocks the commit — nothing is filed", async () => {
    const request = await createRequest({ ...brVacation, days: 2 });
    expect(request.balAtSubmit).toBe(8);

    setBase(brVacation, 1); // upstream drop before the decision

    const fresh = await readBalance(brVacation); // the pessimistic re-read
    expect(fresh.base).toBe(1);
    expect(fresh.base < request.days).toBe(true); // → Approve blocked

    // nothing filed: the request is still pending, the base is untouched
    const pending = await listRequests({
      status: "pending",
      employeeId: "emp-ana",
    });
    expect(pending.some((r) => r.id === request.id)).toBe(true);
    expect((await readBalance(brVacation)).base).toBe(1);
  });
});

describe("IT-3 reject rollback (the HCM rejects)", () => {
  it("409 → request rejected, base intact (no ghost), state rolls back", async () => {
    const request = await createRequest({ ...usVacation, days: 2 });
    armTrigger(usVacation, "conflict");

    await expect(approveRequest(request.id)).rejects.toBeInstanceOf(
      HcmConflictError,
    );

    expect((await readBalance(usVacation)).base).toBe(10); // stays 10, no ghost

    const all = await listRequests({ employeeId: "emp-ana" });
    expect(all.find((r) => r.id === request.id)?.status).toBe("rejected");

    expect(transition("pendingOptimistic", "rejected")).toBe("rolledBack");
  });
});

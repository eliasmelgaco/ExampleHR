// CT-3 (TRD 6.4 / §7): each status maps to the correct visual state + badge.
import { describe, it, expect } from "vitest";
import { deriveCardState, type CardStateInput } from "@/lib/balance/cardState";
import { applyOptimistic, emptyLedger } from "@/lib/balance/optimisticReducer";

const ready = (over: Partial<CardStateInput>): CardStateInput => ({
  phase: "ready",
  requestState: "idle",
  ledger: emptyLedger(10),
  ...over,
});

const withDelta = (base: number, days: number) =>
  applyOptimistic(emptyLedger(base), "r1", days);

describe("deriveCardState badge + visual-state mapping", () => {
  it("maps each of the 12 states to its badge", () => {
    expect(deriveCardState({ phase: "loading", requestState: "idle" }).badge).toBe(
      "Loading…",
    );
    expect(deriveCardState({ phase: "empty", requestState: "idle" }).badge).toBe(
      "No balance",
    );
    expect(deriveCardState(ready({})).badge).toBe("Confirmed");
    expect(deriveCardState(ready({ stale: true })).badge).toBe("Stale");
    expect(
      deriveCardState(
        ready({ requestState: "pendingOptimistic", ledger: withDelta(10, 2) }),
      ).badge,
    ).toBe("Pending");
    expect(deriveCardState(ready({ requestState: "rolledBack" })).badge).toBe(
      "Rolled back",
    );
    expect(
      deriveCardState(
        ready({
          requestState: "rolledBack",
          rejection: { reason: "insufficient_balance" },
        }),
      ).badge,
    ).toBe("Rejected: insufficient balance");
    expect(deriveCardState(ready({ requestState: "reconciling" })).badge).toBe(
      "Needs review",
    );
    expect(deriveCardState(ready({ upstreamChanged: true })).badge).toBe(
      "Balance updated",
    );
    expect(deriveCardState(ready({ requestState: "inDoubt" })).badge).toBe(
      "No response",
    );
    expect(
      deriveCardState(
        ready({ requestState: "conflicted", ledger: withDelta(1, 2) }),
      ).badge,
    ).toBe("At risk");
    expect(deriveCardState(ready({ requestState: "retryExhausted" })).badge).toBe(
      "Retry exhausted",
    );
  });

  it("maps the request lifecycle to the right visual state", () => {
    expect(deriveCardState(ready({ requestState: "reconciling" })).visualState).toBe(
      "hcm-silently-wrong",
    );
    expect(
      deriveCardState(
        ready({ requestState: "conflicted", ledger: withDelta(1, 2) }),
      ).visualState,
    ).toBe("base-dropped/rebase");
    expect(
      deriveCardState(
        ready({
          requestState: "rolledBack",
          rejection: { reason: "insufficient_balance" },
        }),
      ).visualState,
    ).toBe("hcm-rejected");
  });
});

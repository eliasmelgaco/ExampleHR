// CT-4 (TRD 6.4): on confirm the "was 10" annotation disappears and the cell goes
// solid. Rendered with React Testing Library.
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { BalanceCard } from "@/components/BalanceCard";
import { deriveCardState } from "@/lib/balance/cardState";
import { applyOptimistic, emptyLedger } from "@/lib/balance/optimisticReducer";
import type { CellKey } from "@/lib/hcm/contracts";

const cell: CellKey = { employeeId: "emp-ana", locationId: "us", type: "vacation" };

describe("BalanceCard", () => {
  it("pending: shows '8', 'was 10', Pending badge, dashed border", () => {
    const vm = deriveCardState({
      phase: "ready",
      requestState: "pendingOptimistic",
      ledger: applyOptimistic(emptyLedger(10), "r1", 2),
    });
    const { container } = render(<BalanceCard cell={cell} vm={vm} />);

    expect(screen.getByText("8")).toBeInTheDocument();
    expect(screen.getByText("was 10")).toBeInTheDocument();
    expect(screen.getByText("Pending")).toBeInTheDocument();
    expect(
      container.querySelector('[data-visual-state="optimistic-pending"]'),
    ).toBeInTheDocument();
    expect(container.querySelector('article[class*="dashed"]')).toBeInTheDocument();
  });

  it("confirmed: no 'was', solid border, shows the confirmed base", () => {
    const vm = deriveCardState({
      phase: "ready",
      requestState: "confirmed",
      ledger: emptyLedger(8),
    });
    const { container } = render(<BalanceCard cell={cell} vm={vm} />);

    expect(screen.getByText("8")).toBeInTheDocument();
    expect(screen.queryByText(/^was /)).toBeNull();
    expect(container.querySelector('[data-visual-state="synced"]')).toBeInTheDocument();
    expect(container.querySelector('article[class*="solid"]')).toBeInTheDocument();
  });
});

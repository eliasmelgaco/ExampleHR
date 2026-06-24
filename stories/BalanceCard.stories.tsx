import type { Meta, StoryObj } from "@storybook/nextjs";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";
import { BalanceCard } from "@/components/BalanceCard";
import { deriveCardState, type CardStateInput } from "@/lib/balance/cardState";
import { applyOptimistic, emptyLedger } from "@/lib/balance/optimisticReducer";
import type { CellKey } from "@/lib/hcm/contracts";

// The 12-state matrix (TRD §7). Every story seeds its state through the real
// data-layer functions — deriveCardState over a reducer ledger + a state-machine
// RequestState — so no status is hand-fabricated. Each play() asserts the visual
// state + badge (the interaction-test proof the 12 states render correctly).
const cell: CellKey = { employeeId: "emp-ana", locationId: "us", type: "vacation" };
const asOf = "2026-06-24T13:45:00.000Z";

function card(input: CardStateInput) {
  return { cell, vm: deriveCardState(input) };
}

async function expectCard(
  canvasElement: HTMLElement,
  visualState: string,
  badge: string,
) {
  const el = canvasElement.querySelector("[data-visual-state]");
  await expect(el?.getAttribute("data-visual-state")).toBe(visualState);
  await expect(within(canvasElement).getByText(badge)).toBeInTheDocument();
}

const meta: Meta<typeof BalanceCard> = {
  title: "TimeOff/BalanceCard",
  component: BalanceCard,
  parameters: { layout: "centered" },
};
export default meta;

type Story = StoryObj<typeof BalanceCard>;

export const Loading: Story = {
  args: card({ phase: "loading", requestState: "idle" }),
  play: ({ canvasElement }) => expectCard(canvasElement, "loading", "Loading…"),
};

export const Empty: Story = {
  args: card({ phase: "empty", requestState: "idle" }),
  play: ({ canvasElement }) => expectCard(canvasElement, "empty", "No balance"),
};

export const Synced: Story = {
  args: card({
    phase: "ready",
    requestState: "idle",
    ledger: emptyLedger(10),
    updatedAt: asOf,
  }),
  play: ({ canvasElement }) => expectCard(canvasElement, "synced", "Confirmed"),
};

export const Stale: Story = {
  args: card({
    phase: "ready",
    requestState: "idle",
    stale: true,
    ledger: emptyLedger(10),
    updatedAt: asOf,
  }),
  play: ({ canvasElement }) => expectCard(canvasElement, "stale", "Stale"),
};

export const OptimisticPending: Story = {
  args: card({
    phase: "ready",
    requestState: "pendingOptimistic",
    ledger: applyOptimistic(emptyLedger(10), "r1", 2),
    updatedAt: asOf,
  }),
  play: async ({ canvasElement }) => {
    await expectCard(canvasElement, "optimistic-pending", "Pending");
    await expect(within(canvasElement).getByText("was 10")).toBeInTheDocument();
  },
};

export const OptimisticRolledBack: Story = {
  args: card({
    phase: "ready",
    requestState: "rolledBack",
    ledger: emptyLedger(10),
    updatedAt: asOf,
  }),
  play: ({ canvasElement }) =>
    expectCard(canvasElement, "optimistic-rolled-back", "Rolled back"),
};

export const HcmRejected: Story = {
  args: card({
    phase: "ready",
    requestState: "rolledBack",
    ledger: emptyLedger(10),
    rejection: { reason: "insufficient_balance" },
    updatedAt: asOf,
  }),
  play: ({ canvasElement }) =>
    expectCard(canvasElement, "hcm-rejected", "Rejected: insufficient balance"),
};

export const HcmSilentlyWrong: Story = {
  args: card({
    phase: "ready",
    requestState: "reconciling",
    ledger: applyOptimistic(emptyLedger(10), "r1", 2),
    updatedAt: asOf,
  }),
  play: ({ canvasElement }) =>
    expectCard(canvasElement, "hcm-silently-wrong", "Needs review"),
};

export const RefreshedMidSession: Story = {
  args: card({
    phase: "ready",
    requestState: "idle",
    upstreamChanged: true,
    ledger: emptyLedger(12),
    updatedAt: asOf,
  }),
  play: ({ canvasElement }) =>
    expectCard(canvasElement, "refreshed-mid-session", "Balance updated"),
};

export const HcmSilentTimeout: Story = {
  args: card({
    phase: "ready",
    requestState: "inDoubt",
    ledger: applyOptimistic(emptyLedger(10), "r1", 2),
    updatedAt: asOf,
  }),
  play: ({ canvasElement }) =>
    expectCard(canvasElement, "hcm-silent/timeout", "No response"),
};

export const BaseDroppedRebase: Story = {
  args: card({
    phase: "ready",
    requestState: "conflicted",
    ledger: applyOptimistic(emptyLedger(1), "r1", 2),
    updatedAt: asOf,
  }),
  play: ({ canvasElement }) =>
    expectCard(canvasElement, "base-dropped/rebase", "At risk"),
};

export const RetryExhausted: Story = {
  args: card({
    phase: "ready",
    requestState: "retryExhausted",
    ledger: applyOptimistic(emptyLedger(10), "r1", 2),
    updatedAt: asOf,
  }),
  play: ({ canvasElement }) =>
    expectCard(canvasElement, "retry-exhausted (5/5)", "Retry exhausted"),
};

// Interaction-triggered transition (TRD 6.4): clicking Submit → optimistic-pending.
// The harness drives the real applyOptimistic + deriveCardState (no backend).
function SubmitHarness() {
  const [submitted, setSubmitted] = useState(false);
  const ledger = submitted
    ? applyOptimistic(emptyLedger(10), "r1", 2)
    : emptyLedger(10);
  const vm = deriveCardState({
    phase: "ready",
    requestState: submitted ? "pendingOptimistic" : "idle",
    ledger,
    updatedAt: asOf,
  });
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
      <BalanceCard cell={cell} vm={vm} />
      <button type="button" onClick={() => setSubmitted(true)}>
        Submit 2 days
      </button>
    </div>
  );
}

export const SubmitTransition: Story = {
  render: () => <SubmitHarness />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const stateOf = () =>
      canvasElement
        .querySelector("[data-visual-state]")
        ?.getAttribute("data-visual-state");

    await expect(stateOf()).toBe("synced");
    await userEvent.click(canvas.getByRole("button", { name: /submit 2 days/i }));
    await expect(stateOf()).toBe("optimistic-pending");
    await expect(canvas.getByText("Pending")).toBeInTheDocument();
    await expect(canvas.getByText("was 10")).toBeInTheDocument();
  },
};

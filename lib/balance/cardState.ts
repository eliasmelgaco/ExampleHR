// The view-model the BalanceCard renders (the typed bridge Phase 3 consumes). It
// maps the request lifecycle state (TRD 3.2) + query flags + the layered ledger to
// one of the 12 visual states (TRD 7), with the badge (CT-3) and the visual
// vocabulary: solid border = confirmed by read-back; dashed = a provisional delta;
// yellow highlight = an upstream mutation; "as of HH:MM" = the cell's age.
import type { ConflictReason } from "../hcm/contracts";
import { computeDisplayed } from "./layered";
import {
  type CellLedger,
  emptyLedger,
  pendingTotal,
} from "./optimisticReducer";
import type { RequestState } from "../stateMachine";

// The 12 states from TRD §7, exact strings.
export type CardVisualState =
  | "loading"
  | "empty"
  | "synced"
  | "stale"
  | "optimistic-pending"
  | "optimistic-rolled-back"
  | "hcm-rejected"
  | "hcm-silently-wrong"
  | "refreshed-mid-session"
  | "hcm-silent/timeout"
  | "base-dropped/rebase"
  | "retry-exhausted (5/5)";

export interface CardViewModel {
  visualState: CardVisualState;
  badge: string;
  displayed: number | null;
  base: number | null;
  pending: number;
  /** The "was 10" prior value shown while pending; disappears on confirm (CT-4). */
  was: number | null;
  asOf: string | null;
  border: "solid" | "dashed";
  highlight: boolean;
  conflicted: boolean;
}

export interface CardStateInput {
  /** Gross query phase before request state is considered. */
  phase: "loading" | "empty" | "ready";
  requestState: RequestState;
  ledger?: CellLedger;
  /** Prior displayed value, for the "was" annotation (defaults to base). */
  was?: number;
  updatedAt?: string;
  /** Query is serving a value that is being revalidated in the background. */
  stale?: boolean;
  /** An anniversary bonus / reset touched the base underneath. */
  upstreamChanged?: boolean;
  /** Present when the HCM explicitly rejected (turns rolledBack into hcm-rejected). */
  rejection?: { reason: ConflictReason };
}

const BADGES: Record<CardVisualState, string> = {
  loading: "Loading…",
  empty: "No balance",
  synced: "Confirmed",
  stale: "Stale",
  "optimistic-pending": "Pending",
  "optimistic-rolled-back": "Rolled back",
  "hcm-rejected": "Rejected",
  "hcm-silently-wrong": "Needs review",
  "refreshed-mid-session": "Balance updated",
  "hcm-silent/timeout": "No response",
  "base-dropped/rebase": "At risk",
  "retry-exhausted (5/5)": "Retry exhausted",
};

const DASHED = new Set<CardVisualState>([
  "optimistic-pending",
  "optimistic-rolled-back",
  "hcm-silently-wrong",
  "hcm-silent/timeout",
  "base-dropped/rebase",
  "retry-exhausted (5/5)",
]);

function pickVisualState(input: CardStateInput): CardVisualState {
  switch (input.requestState) {
    case "pendingOptimistic":
      return "optimistic-pending";
    case "reconciling":
      return "hcm-silently-wrong";
    case "inDoubt":
      return "hcm-silent/timeout";
    case "retryExhausted":
      return "retry-exhausted (5/5)";
    case "conflicted":
      return "base-dropped/rebase";
    case "rolledBack":
      return input.rejection ? "hcm-rejected" : "optimistic-rolled-back";
    case "confirmed":
    case "idle":
    default:
      if (input.upstreamChanged) return "refreshed-mid-session";
      if (input.stale) return "stale";
      return "synced";
  }
}

function badgeFor(
  visualState: CardVisualState,
  rejection?: { reason: ConflictReason },
): string {
  if (visualState === "hcm-rejected" && rejection) {
    return rejection.reason === "insufficient_balance"
      ? "Rejected: insufficient balance"
      : "Rejected: invalid dimension";
  }
  return BADGES[visualState];
}

function neutralCard(visualState: "loading" | "empty"): CardViewModel {
  return {
    visualState,
    badge: BADGES[visualState],
    displayed: null,
    base: null,
    pending: 0,
    was: null,
    asOf: null,
    border: "solid",
    highlight: false,
    conflicted: false,
  };
}

export function deriveCardState(input: CardStateInput): CardViewModel {
  if (input.phase === "loading") return neutralCard("loading");
  if (input.phase === "empty") return neutralCard("empty");

  const ledger = input.ledger ?? emptyLedger(0);
  const pending = pendingTotal(ledger);
  const { displayed, conflicted } = computeDisplayed(ledger.base, pending);
  const visualState = pickVisualState(input);

  return {
    visualState,
    badge: badgeFor(visualState, input.rejection),
    displayed,
    base: ledger.base,
    pending,
    was: visualState === "optimistic-pending" ? input.was ?? ledger.base : null,
    asOf: input.updatedAt ?? null,
    border: DASHED.has(visualState) ? "dashed" : "solid",
    highlight:
      visualState === "refreshed-mid-session" || (input.upstreamChanged ?? false),
    conflicted,
  };
}

// The cell ledger (TRD 5.2): the authoritative `base` (HCM) plus the pending
// optimistic deltas layered on top. In the server-backed pipeline the pending
// layer is the mock's pending-request list; this module is the immutable ledger
// view the card derivation reads (`displayed = base − pendingTotal`). The pending
// requests are folded into a ledger via `applyOptimistic`. A list (not one delta)
// supports stacked requests on a cell (TRD 8.2).

export interface PendingDelta {
  id: string;
  days: number;
}

export interface CellLedger {
  base: number;
  pending: PendingDelta[];
}

export function emptyLedger(base: number): CellLedger {
  return { base, pending: [] };
}

export function pendingTotal(ledger: CellLedger): number {
  return ledger.pending.reduce((sum, delta) => sum + delta.days, 0);
}

/** Layer a pending delta on top. Immutable — the previous ledger is preserved. */
export function applyOptimistic(
  ledger: CellLedger,
  id: string,
  days: number,
): CellLedger {
  return { ...ledger, pending: [...ledger.pending, { id, days }] };
}

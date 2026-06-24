// Pure helpers over the server's pending-request list (the pending layer). These
// are the optimistic add/revert subjects (CT-5): onMutate snapshots the list and
// `addOptimistic`s; onError restores the snapshot; onSettled refetches the truth.
import type { CellKey, PendingRequest } from "@/lib/hcm/contracts";

function sameCell(request: PendingRequest, cell: CellKey): boolean {
  return (
    request.employeeId === cell.employeeId &&
    request.locationId === cell.locationId &&
    request.type === cell.type
  );
}

export function pendingForCell(
  requests: PendingRequest[],
  cell: CellKey,
): PendingRequest[] {
  return requests.filter((r) => r.status === "pending" && sameCell(r, cell));
}

/** Total pending days for a cell (the optimistic decrement). */
export function pendingDays(requests: PendingRequest[], cell: CellKey): number {
  return pendingForCell(requests, cell).reduce((sum, r) => sum + r.days, 0);
}

export function addOptimistic(
  requests: PendingRequest[],
  request: PendingRequest,
): PendingRequest[] {
  return [...requests, request];
}

export function removeById(
  requests: PendingRequest[],
  id: string,
): PendingRequest[] {
  return requests.filter((r) => r.id !== id);
}

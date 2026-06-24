// React Query keys (TRD 3.3). Balance is per employee × location × type, so each
// cell is its own query. Corpus is the single batch read for hydration. Requests is
// the server-owned queue (the manager's pending list / an employee's own requests);
// React Query only caches it — the mock is the source of truth.
import type { CellKey, RequestStatus } from "./hcm/contracts";

export const queryKeys = {
  balance: (cell: CellKey) =>
    ["balance", cell.employeeId, cell.locationId, cell.type] as const,
  corpus: () => ["corpus"] as const,
  requests: (filter: { status?: RequestStatus; employeeId?: string } = {}) =>
    ["requests", filter.status ?? null, filter.employeeId ?? null] as const,
  /** Prefix to invalidate every requests query at once. */
  requestsRoot: () => ["requests"] as const,
};

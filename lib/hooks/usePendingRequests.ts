"use client";

// Reads the server-owned request queue (TRD 3.5). The manager passes
// { status: "pending" }; an employee passes { employeeId } (optionally a status).
// React Query only caches this read — the mock is the source of truth.
import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "../queryKeys";
import { listRequests } from "../hcm/client";
import type { RequestStatus } from "../hcm/contracts";

export function usePendingRequests(
  filter: { status?: RequestStatus; employeeId?: string } = {},
) {
  return useQuery({
    queryKey: queryKeys.requests(filter),
    queryFn: ({ signal }) => listRequests(filter, signal),
  });
}

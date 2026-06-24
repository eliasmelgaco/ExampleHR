"use client";

// Per-cell authoritative read (TRD 5.1). Returns just the base — the pending layer
// lives in the requests list (a separate query), so a base refetch never touches
// pending (TRD 5.5, now structural). `fresh` forces a fresh fetch on mount, which
// is the manager's pessimistic re-read at commit (TRD 5.4).
import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "../queryKeys";
import { readBalance } from "../hcm/client";
import type { CellKey } from "../hcm/contracts";

export function useBalanceQuery(
  cell: CellKey,
  options: { enabled?: boolean; fresh?: boolean } = {},
) {
  const { enabled = true, fresh = false } = options;
  return useQuery({
    queryKey: queryKeys.balance(cell),
    queryFn: ({ signal }) => readBalance(cell, signal),
    enabled,
    ...(fresh ? { staleTime: 0, refetchOnMount: "always" as const } : {}),
  });
}

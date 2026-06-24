"use client";

// Batch hydration + periodic reconciliation (TRD 5.1). One corpus call fills the
// grid and catches upstream mutations across many cells (anniversary bonus,
// start-of-year reset). Each result seeds the per-cell balance query so the cards
// read a warm cache; pending lives in the requests query and is untouched here.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../queryKeys";
import { readCorpus } from "../hcm/client";
import type { BalanceResponse, CorpusResponse } from "../hcm/contracts";

export function useCorpusQuery() {
  const queryClient = useQueryClient();

  return useQuery({
    queryKey: queryKeys.corpus(),
    queryFn: async ({ signal }): Promise<CorpusResponse> => {
      const corpus = await readCorpus(signal);
      for (const cell of corpus.cells) {
        const balance: BalanceResponse = {
          cell: {
            employeeId: cell.employeeId,
            locationId: cell.locationId,
            type: cell.type,
          },
          base: cell.base,
          updatedAt: cell.updatedAt,
        };
        queryClient.setQueryData(queryKeys.balance(cell), balance);
      }
      return corpus;
    },
  });
}

"use client";

// Manager approve = the HCM write + read-back (TRD 3.1 pessimistic commit; the
// ApprovalCard does the fresh re-read + block first). After the write, re-read the
// cell and compare to the claimed balance: match → confirmed, mismatch → reconciling
// (the lie, IT-1). A 409 throws HcmConflictError → the caller shows rolledBack. The
// outcome RequestState is produced by the real state machine, never invented.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../queryKeys";
import { approveRequest, readBalance } from "../hcm/client";
import type { CellKey, PendingRequest } from "../hcm/contracts";
import type { RequestState } from "../stateMachine";
import { resolveApproveOutcome } from "../requests/approveOutcome";

export interface ApproveOutcome {
  requestState: RequestState; // "confirmed" | "reconciling"
  balance?: number;
}

export function useApproveRequest() {
  const queryClient = useQueryClient();

  return useMutation<ApproveOutcome, Error, PendingRequest>({
    mutationFn: async (request) => {
      const cell: CellKey = {
        employeeId: request.employeeId,
        locationId: request.locationId,
        type: request.type,
      };
      const approved = await approveRequest(request.id);
      const readback = await readBalance(cell);
      const requestState = resolveApproveOutcome(approved.balance, readback.base);
      return {
        requestState,
        balance: requestState === "confirmed" ? readback.base : undefined,
      };
    },
    onSettled: (_data, _error, request) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.requestsRoot(),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.balance({
          employeeId: request.employeeId,
          locationId: request.locationId,
          type: request.type,
        }),
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.corpus() });
    },
  });
}

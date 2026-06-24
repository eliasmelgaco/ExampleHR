"use client";

// Employee submit (TRD 3.1, optimistic). Creates a real pending request in the
// mock; onMutate optimistically adds a temp pending entry to the list cache so the
// card shows PENDING instantly (displayed = base − pending); onError reverts to the
// snapshot; onSettled refetches the truth + the cell base.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../queryKeys";
import { createRequest } from "../hcm/client";
import type { PendingRequest, RequestInput } from "../hcm/contracts";
import { addOptimistic } from "../requests/pending";

interface SubmitContext {
  listKey: ReturnType<typeof queryKeys.requests>;
  previous?: PendingRequest[];
}

export function useSubmitRequest() {
  const queryClient = useQueryClient();

  return useMutation<PendingRequest, Error, RequestInput, SubmitContext>({
    mutationFn: (input) => createRequest(input),
    onMutate: async (input) => {
      const listKey = queryKeys.requests({
        employeeId: input.employeeId,
        status: "pending",
      });
      await queryClient.cancelQueries({ queryKey: listKey });
      const previous = queryClient.getQueryData<PendingRequest[]>(listKey);
      const optimistic: PendingRequest = {
        id: `optimistic-${crypto.randomUUID()}`,
        employeeId: input.employeeId,
        locationId: input.locationId,
        type: input.type,
        days: input.days,
        status: "pending",
        balAtSubmit: 0,
        createdAt: new Date().toISOString(),
      };
      if (previous) {
        queryClient.setQueryData<PendingRequest[]>(
          listKey,
          addOptimistic(previous, optimistic),
        );
      }
      return { listKey, previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous) {
        queryClient.setQueryData(context.listKey, context.previous);
      }
    },
    onSettled: (_data, _error, input) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.requestsRoot(),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.balance({
          employeeId: input.employeeId,
          locationId: input.locationId,
          type: input.type,
        }),
      });
    },
  });
}

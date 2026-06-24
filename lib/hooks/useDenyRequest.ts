"use client";

// Manager deny / employee withdraw — clears a pending request (no balance change).
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../queryKeys";
import { denyRequest } from "../hcm/client";
import type { PendingRequest } from "../hcm/contracts";

export function useDenyRequest() {
  const queryClient = useQueryClient();

  return useMutation<PendingRequest, Error, PendingRequest>({
    mutationFn: (request) => denyRequest(request.id),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.requestsRoot() });
    },
  });
}

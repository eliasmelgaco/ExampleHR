"use client";

import { useState, type ReactNode } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { makeQueryClient } from "@/lib/queryClient";

/**
 * App-wide React Query provider. One QueryClient per browser session, created
 * lazily so it is never shared across requests on the server. Defaults
 * (staleTime, retry/backoff, refetchInterval for reconciliation) live in
 * `makeQueryClient` (TRD 3.3/5.1/5.6).
 */
export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => makeQueryClient());

  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

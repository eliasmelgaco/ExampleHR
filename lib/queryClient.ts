// Shared QueryClient factory (TRD 3.3/5.1/5.6). Background mode (the app) does
// periodic reconciliation via refetchInterval + refetch-on-focus, and retries
// reads with exponential backoff capped at MAX_RETRIES (feeding inDoubt →
// retryExhausted). Explicit rejections (409 / 404) are never retried. Story mode
// disables timers/retries so a story renders a single deterministic state.
import { QueryClient } from "@tanstack/react-query";
import { HcmConflictError, HcmNotFoundError } from "./hcm/client";
import { MAX_RETRIES } from "./stateMachine";

const STALE_TIME_MS = 30_000;
const RECONCILE_INTERVAL_MS = 60_000;
const MAX_BACKOFF_MS = 30_000;

export function makeQueryClient(opts: { background?: boolean } = {}): QueryClient {
  const background = opts.background ?? true;

  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: STALE_TIME_MS,
        refetchInterval: background ? RECONCILE_INTERVAL_MS : false,
        refetchOnWindowFocus: background,
        retry: background
          ? (failureCount: number, error: Error) => {
              // Never retry an explicit rejection — only silence/transient errors.
              if (
                error instanceof HcmConflictError ||
                error instanceof HcmNotFoundError
              ) {
                return false;
              }
              return failureCount < MAX_RETRIES;
            }
          : false,
        retryDelay: (attempt: number) =>
          Math.min(1000 * 2 ** attempt, MAX_BACKOFF_MS),
      },
      mutations: { retry: false },
    },
  });
}

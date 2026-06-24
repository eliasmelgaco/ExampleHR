// The request lifecycle state machine (TRD 3.2). State names are the EXACT literals
// from the TRD (CLAUDE.md Tier-1 #6). `transition` encodes the happy path and every
// failure/recovery edge from the two 3.2 diagrams; an event with no edge for the
// current state is a no-op (returns the same state).

export type RequestState =
  | "idle"
  | "pendingOptimistic"
  | "confirmed"
  | "rolledBack"
  | "reconciling"
  | "inDoubt"
  | "retryExhausted"
  | "conflicted";

export type RequestEvent =
  | "submit" // idle → pendingOptimistic
  | "readbackMatch" // pendingOptimistic → confirmed
  | "rejected" // pendingOptimistic → rolledBack (HCM 409)
  | "readbackMismatch" // pendingOptimistic → reconciling (200 but lies)
  | "timeout" // pendingOptimistic → inDoubt (silence)
  | "negativeRebase" // pendingOptimistic → conflicted (base dropped below pending)
  | "retrySuccess" // inDoubt → confirmed
  | "retryRejected" // inDoubt → rolledBack
  | "backoffExhausted" // inDoubt → retryExhausted (5 of 5)
  | "manualRefresh" // retryExhausted → inDoubt
  | "hcmAccepts" // conflicted → confirmed
  | "hcmRejects" // conflicted → rolledBack
  | "withdraw" // conflicted → idle
  | "laterReadDisagrees" // confirmed → reconciling (late contradiction)
  | "retry" // rolledBack → pendingOptimistic
  | "resubmit" // reconciling → pendingOptimistic
  | "discard"; // reconciling → idle

/** Auto-retry budget for the inDoubt state before it becomes retryExhausted. */
export const MAX_RETRIES = 5;

const TRANSITIONS: Record<
  RequestState,
  Partial<Record<RequestEvent, RequestState>>
> = {
  idle: { submit: "pendingOptimistic" },
  pendingOptimistic: {
    readbackMatch: "confirmed",
    rejected: "rolledBack",
    readbackMismatch: "reconciling",
    timeout: "inDoubt",
    negativeRebase: "conflicted",
  },
  confirmed: { laterReadDisagrees: "reconciling" },
  rolledBack: { retry: "pendingOptimistic" },
  reconciling: { resubmit: "pendingOptimistic", discard: "idle" },
  inDoubt: {
    retrySuccess: "confirmed",
    retryRejected: "rolledBack",
    backoffExhausted: "retryExhausted",
  },
  retryExhausted: { manualRefresh: "inDoubt" },
  conflicted: {
    hcmAccepts: "confirmed",
    hcmRejects: "rolledBack",
    withdraw: "idle",
  },
};

export function transition(
  state: RequestState,
  event: RequestEvent,
): RequestState {
  return TRANSITIONS[state][event] ?? state;
}

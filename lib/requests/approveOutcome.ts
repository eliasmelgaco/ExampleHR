// Resolve the manager-approve outcome from the read-back compare (TRD 5.6 / IT-1):
// the read-back matching the claimed balance confirms the request; a mismatch is
// the lie → reconciling. Driven through the real state machine so the status is
// never invented. Shared by the approve hook and the IT-1 integration test.
import { transition, type RequestState } from "../stateMachine";

export function resolveApproveOutcome(
  claimedBalance: number,
  readbackBase: number,
): RequestState {
  const submitted = transition("idle", "submit");
  return readbackBase === claimedBalance
    ? transition(submitted, "readbackMatch")
    : transition(submitted, "readbackMismatch");
}

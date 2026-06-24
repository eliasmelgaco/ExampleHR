// HCM fetch client. Wraps the mock endpoints with the TRD 5.6 timeouts (read 10s,
// write 60s) via AbortSignal.timeout, merged with the caller's signal. Failure
// modes map to typed errors so the hooks / state machine can branch: 409 →
// conflict, 404 → not found, abort/timeout → silence.
import {
  type ApproveResponse,
  type BalanceResponse,
  type CellKey,
  type ConflictReason,
  type ConflictResponse,
  type CorpusResponse,
  type PendingRequest,
  type RequestEnvelope,
  type RequestInput,
  type RequestStatus,
  type RequestsListResponse,
} from "./contracts";

const READ_TIMEOUT_MS = 10_000;
const WRITE_TIMEOUT_MS = 60_000;

export class HcmConflictError extends Error {
  readonly reason: ConflictReason;
  constructor(reason: ConflictReason) {
    super(reason);
    this.name = "HcmConflictError";
    this.reason = reason;
  }
}

export class HcmNotFoundError extends Error {
  constructor() {
    super("not found");
    this.name = "HcmNotFoundError";
  }
}

export class HcmTimeoutError extends Error {
  constructor() {
    super("hcm timeout");
    this.name = "HcmTimeoutError";
  }
}

function isAbort(error: unknown): boolean {
  return (
    error instanceof DOMException &&
    (error.name === "AbortError" || error.name === "TimeoutError")
  );
}

function withTimeout(timeoutMs: number, signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

// --- reads -----------------------------------------------------------------

export async function readBalance(
  cell: CellKey,
  signal?: AbortSignal,
): Promise<BalanceResponse> {
  const params = new URLSearchParams({
    employeeId: cell.employeeId,
    locationId: cell.locationId,
    type: cell.type,
  });
  let res: Response;
  try {
    res = await fetch(`/api/hcm/balance?${params.toString()}`, {
      signal: withTimeout(READ_TIMEOUT_MS, signal),
    });
  } catch (error) {
    if (isAbort(error)) throw new HcmTimeoutError();
    throw error;
  }
  if (res.status === 404) throw new HcmNotFoundError();
  if (!res.ok) throw new Error(`balance read failed: ${res.status}`);
  return (await res.json()) as BalanceResponse;
}

export async function readCorpus(signal?: AbortSignal): Promise<CorpusResponse> {
  let res: Response;
  try {
    res = await fetch("/api/hcm/corpus", {
      signal: withTimeout(READ_TIMEOUT_MS, signal),
    });
  } catch (error) {
    if (isAbort(error)) throw new HcmTimeoutError();
    throw error;
  }
  if (!res.ok) throw new Error(`corpus read failed: ${res.status}`);
  return (await res.json()) as CorpusResponse;
}

export async function listRequests(
  filter: { status?: RequestStatus; employeeId?: string } = {},
  signal?: AbortSignal,
): Promise<PendingRequest[]> {
  const params = new URLSearchParams();
  if (filter.status) params.set("status", filter.status);
  if (filter.employeeId) params.set("employeeId", filter.employeeId);
  const qs = params.toString();
  let res: Response;
  try {
    res = await fetch(`/api/hcm/requests${qs ? `?${qs}` : ""}`, {
      signal: withTimeout(READ_TIMEOUT_MS, signal),
    });
  } catch (error) {
    if (isAbort(error)) throw new HcmTimeoutError();
    throw error;
  }
  if (!res.ok) throw new Error(`list requests failed: ${res.status}`);
  return ((await res.json()) as RequestsListResponse).requests;
}

// --- writes ----------------------------------------------------------------

/** Employee submit — creates a pending request (no balance change). */
export async function createRequest(
  input: RequestInput,
  signal?: AbortSignal,
): Promise<PendingRequest> {
  let res: Response;
  try {
    res = await fetch("/api/hcm/requests", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
      signal: withTimeout(WRITE_TIMEOUT_MS, signal),
    });
  } catch (error) {
    if (isAbort(error)) throw new HcmTimeoutError();
    throw error;
  }
  if (res.status === 409) {
    throw new HcmConflictError(((await res.json()) as ConflictResponse).error);
  }
  if (!res.ok) throw new Error(`create request failed: ${res.status}`);
  return ((await res.json()) as RequestEnvelope).request;
}

/** Manager approve — the HCM write. May 409 (conflict) or hang (timeout). */
export async function approveRequest(
  id: string,
  signal?: AbortSignal,
): Promise<ApproveResponse> {
  let res: Response;
  try {
    res = await fetch(`/api/hcm/requests/${encodeURIComponent(id)}/approve`, {
      method: "POST",
      signal: withTimeout(WRITE_TIMEOUT_MS, signal),
    });
  } catch (error) {
    if (isAbort(error)) throw new HcmTimeoutError();
    throw error;
  }
  if (res.status === 404) throw new HcmNotFoundError();
  if (res.status === 409) {
    throw new HcmConflictError(((await res.json()) as ConflictResponse).error);
  }
  if (!res.ok) throw new Error(`approve failed: ${res.status}`);
  return (await res.json()) as ApproveResponse;
}

/** Manager deny / employee withdraw — clears a pending request, no balance change. */
export async function denyRequest(
  id: string,
  signal?: AbortSignal,
): Promise<PendingRequest> {
  let res: Response;
  try {
    res = await fetch(`/api/hcm/requests/${encodeURIComponent(id)}/deny`, {
      method: "POST",
      signal: withTimeout(WRITE_TIMEOUT_MS, signal),
    });
  } catch (error) {
    if (isAbort(error)) throw new HcmTimeoutError();
    throw error;
  }
  if (res.status === 404) throw new HcmNotFoundError();
  if (!res.ok) throw new Error(`deny failed: ${res.status}`);
  return ((await res.json()) as RequestEnvelope).request;
}

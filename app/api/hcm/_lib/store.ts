// In-memory mock HCM store (TRD 3.4). No database, no files — the mock's job is to
// simulate behavior, not to persist. State is stashed on `globalThis` so it
// survives Next dev HMR / route-segment module isolation; `resetStore()` gives a
// clean slate. Everything is deterministic: bad behaviors happen only when armed.
//
// Request lifecycle (the pipeline): the employee submit `createRequest` makes a
// `pending` record (no balance change). The manager `approveRequest` is the actual
// HCM write — that is where the lie/conflict/silence triggers fire — decrementing
// the base on accept. `denyRequest` refuses with no balance change.

import {
  type ArmedTrigger,
  type Cell,
  type CellKey,
  type ConflictReason,
  type LeaveType,
  type PendingRequest,
  type RequestInput,
  type RequestStatus,
  type TriggerBehavior,
  type TriggerOptions,
} from "./types";

interface MockStore {
  cells: Map<string, Cell>;
  triggers: Map<string, ArmedTrigger>;
  requests: PendingRequest[];
  reqCounter: number;
}

/** Deterministic fixture matrix. Includes a base=10 cell (IT cases) and a low cell
 *  (base=3, for natural over-request). The real source of truth — not UI fixtures. */
const SEED: ReadonlyArray<{
  employeeId: string;
  locationId: string;
  type: LeaveType;
  base: number;
}> = [
  { employeeId: "emp-ana", locationId: "us", type: "vacation", base: 10 },
  { employeeId: "emp-ana", locationId: "us", type: "sick", base: 5 },
  { employeeId: "emp-ana", locationId: "br", type: "vacation", base: 8 },
  { employeeId: "emp-bruno", locationId: "us", type: "vacation", base: 3 },
  { employeeId: "emp-bruno", locationId: "br", type: "vacation", base: 12 },
  { employeeId: "emp-bruno", locationId: "br", type: "sick", base: 4 },
];

function now(): string {
  return new Date().toISOString();
}

export function toKey(cell: CellKey): string {
  return `${cell.employeeId}::${cell.locationId}::${cell.type}`;
}

function createSeededStore(): MockStore {
  const cells = new Map<string, Cell>();
  const ts = now();
  for (const seed of SEED) {
    const cell: Cell = {
      employeeId: seed.employeeId,
      locationId: seed.locationId,
      type: seed.type,
      base: seed.base,
      updatedAt: ts,
    };
    cells.set(toKey(cell), cell);
  }
  return { cells, triggers: new Map(), requests: [], reqCounter: 0 };
}

const globalForStore = globalThis as unknown as { __mockHcmStore?: MockStore };

function getStore(): MockStore {
  if (!globalForStore.__mockHcmStore) {
    globalForStore.__mockHcmStore = createSeededStore();
  }
  return globalForStore.__mockHcmStore;
}

export function resetStore(): void {
  globalForStore.__mockHcmStore = createSeededStore();
}

// --- reads -----------------------------------------------------------------

export function getCell(key: CellKey): Cell | undefined {
  return getStore().cells.get(toKey(key));
}

export function listCells(): Cell[] {
  return [...getStore().cells.values()];
}

// --- base mutations (driven by the control plane) --------------------------

export function setBase(key: CellKey, base: number): Cell | undefined {
  const store = getStore();
  const k = toKey(key);
  const cell = store.cells.get(k);
  if (!cell) return undefined;
  const updated: Cell = { ...cell, base, updatedAt: now() };
  store.cells.set(k, updated);
  return updated;
}

/** Anniversary bonus (TRD 5.3): raise the base; pending is a client concept. */
export function applyBonus(key: CellKey, amount: number): Cell | undefined {
  const cell = getCell(key);
  if (!cell) return undefined;
  return setBase(key, cell.base + amount);
}

// --- triggers --------------------------------------------------------------

export function armTrigger(
  key: CellKey,
  behavior: TriggerBehavior,
  options: TriggerOptions = {},
): void {
  getStore().triggers.set(toKey(key), { behavior, options });
}

function peekTrigger(key: CellKey): ArmedTrigger | undefined {
  return getStore().triggers.get(toKey(key));
}

function consumeTrigger(key: CellKey): void {
  const store = getStore();
  const k = toKey(key);
  const trigger = store.triggers.get(k);
  if (trigger && !trigger.options.sticky) {
    store.triggers.delete(k);
  }
}

// --- silence (abortable hang) ----------------------------------------------

export function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(() => resolve(), ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new DOMException("Aborted", "AbortError"));
      },
      { once: true },
    );
  });
}

/** If `silence` is armed on the cell, hang for the configured delay (the client's
 *  read/write timeout is what actually aborts — TRD 5.6). */
export async function maybeSilence(
  key: CellKey,
  signal: AbortSignal | undefined,
  defaultMs: number,
): Promise<void> {
  const trigger = peekTrigger(key);
  if (trigger?.behavior === "silence") {
    consumeTrigger(key);
    await delay(trigger.options.delayMs ?? defaultMs, signal);
  }
}

// --- request lifecycle -----------------------------------------------------

function nextRequestId(): string {
  const store = getStore();
  store.reqCounter += 1;
  return `req-${store.reqCounter}`;
}

function patchRequest(
  id: string,
  patch: Partial<PendingRequest>,
): PendingRequest | undefined {
  const store = getStore();
  const idx = store.requests.findIndex((r) => r.id === id);
  if (idx === -1) return undefined;
  const updated = { ...store.requests[idx], ...patch };
  store.requests[idx] = updated;
  return updated;
}

export function getRequest(id: string): PendingRequest | undefined {
  return getStore().requests.find((r) => r.id === id);
}

export function listRequests(
  filter: { status?: RequestStatus; employeeId?: string } = {},
): PendingRequest[] {
  return getStore().requests.filter(
    (r) =>
      (filter.status === undefined || r.status === filter.status) &&
      (filter.employeeId === undefined || r.employeeId === filter.employeeId),
  );
}

export type CreateResult =
  | { kind: "created"; request: PendingRequest }
  | { kind: "conflict"; reason: ConflictReason }
  | { kind: "bad_request"; message: string };

/** Employee submit: create a pending request. No balance change yet. */
export function createRequest(input: RequestInput): CreateResult {
  if (!Number.isFinite(input.days) || input.days <= 0) {
    return { kind: "bad_request", message: "days must be a positive number" };
  }
  const key: CellKey = {
    employeeId: input.employeeId,
    locationId: input.locationId,
    type: input.type,
  };
  const cell = getCell(key);
  if (!cell) return { kind: "conflict", reason: "invalid_dimension" };

  const request: PendingRequest = {
    id: nextRequestId(),
    employeeId: key.employeeId,
    locationId: key.locationId,
    type: key.type,
    days: input.days,
    status: "pending",
    balAtSubmit: cell.base,
    createdAt: now(),
  };
  getStore().requests.push(request);
  return { kind: "created", request };
}

export type ApproveResult =
  | { kind: "accepted"; request: PendingRequest; balance: number }
  | { kind: "lie"; request: PendingRequest; claimedBalance: number }
  | { kind: "conflict"; reason: ConflictReason }
  | { kind: "not_found" }
  | { kind: "bad_request"; message: string };

/**
 * Manager approve = the HCM write (TRD 3.1 pessimistic commit; the caller does the
 * fresh re-read + block first). Resolution order: silence → conflict → lie →
 * validate days≤base → accept (decrement). Triggers are one-shot.
 */
export async function approveRequest(
  id: string,
  signal?: AbortSignal,
): Promise<ApproveResult> {
  const request = getRequest(id);
  if (!request) return { kind: "not_found" };
  if (request.status !== "pending") {
    return { kind: "bad_request", message: "request is not pending" };
  }
  const key: CellKey = {
    employeeId: request.employeeId,
    locationId: request.locationId,
    type: request.type,
  };

  await maybeSilence(key, signal, 60_000); // may reject on abort (no-ack write)

  const trigger = peekTrigger(key);
  if (trigger?.behavior === "conflict") {
    consumeTrigger(key);
    const reason = trigger.options.reason ?? "insufficient_balance";
    patchRequest(id, { status: "rejected", rejection: reason, decidedAt: now() });
    return { kind: "conflict", reason };
  }
  if (trigger?.behavior === "lie") {
    consumeTrigger(key);
    const cell = getCell(key);
    if (!cell) {
      patchRequest(id, {
        status: "rejected",
        rejection: "invalid_dimension",
        decidedAt: now(),
      });
      return { kind: "conflict", reason: "invalid_dimension" };
    }
    const claimedBalance = cell.base - request.days;
    // The lie: report success but DON'T decrement (or set a wrong value), so the
    // read-back disagrees (TRD 5.6 / IT-1).
    if (trigger.options.persistBase !== undefined) {
      setBase(key, trigger.options.persistBase);
    }
    const updated = patchRequest(id, { status: "accepted", decidedAt: now() });
    return { kind: "lie", request: updated ?? request, claimedBalance };
  }

  const cell = getCell(key);
  if (!cell) {
    patchRequest(id, {
      status: "rejected",
      rejection: "invalid_dimension",
      decidedAt: now(),
    });
    return { kind: "conflict", reason: "invalid_dimension" };
  }
  if (request.days > cell.base) {
    patchRequest(id, {
      status: "rejected",
      rejection: "insufficient_balance",
      decidedAt: now(),
    });
    return { kind: "conflict", reason: "insufficient_balance" };
  }
  const updatedCell = setBase(key, cell.base - request.days);
  const updated = patchRequest(id, { status: "accepted", decidedAt: now() });
  return {
    kind: "accepted",
    request: updated ?? request,
    balance: updatedCell?.base ?? cell.base - request.days,
  };
}

/** Manager deny: refuse a pending request, no balance change. */
export function denyRequest(id: string): PendingRequest | undefined {
  if (!getRequest(id)) return undefined;
  return patchRequest(id, { status: "denied", decidedAt: now() });
}

// --- debug -----------------------------------------------------------------

export function dumpState() {
  const store = getStore();
  return {
    cells: [...store.cells.values()],
    triggers: [...store.triggers.entries()].map(([key, trigger]) => ({
      key,
      behavior: trigger.behavior,
      options: trigger.options,
    })),
    requests: store.requests,
  };
}

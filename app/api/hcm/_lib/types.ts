// Domain types for the in-memory mock HCM (TRD 3.4). Balance is per
// employee × location × type — a matrix of cells, each with its own state.

export const LEAVE_TYPES = ["vacation", "sick", "personal"] as const;

export type LeaveType = (typeof LEAVE_TYPES)[number];

export function isLeaveType(value: string): value is LeaveType {
  return (LEAVE_TYPES as readonly string[]).includes(value);
}

/** Identifies a single balance cell. */
export interface CellKey {
  employeeId: string;
  locationId: string;
  type: LeaveType;
}

/** A balance cell as the HCM owns it: the authoritative base + its age. */
export interface Cell extends CellKey {
  base: number;
  updatedAt: string; // ISO timestamp
}

/** The three forced bad behaviors a cell can be armed with (TRD 3.4 / 5.6). */
export type TriggerBehavior = "lie" | "conflict" | "silence";

export type ConflictReason = "insufficient_balance" | "invalid_dimension";

export interface TriggerOptions {
  /** For `conflict`: which rejection reason to return. */
  reason?: ConflictReason;
  /** For `lie`: the base the store actually keeps (default: leave unchanged). */
  persistBase?: number;
  /** For `silence`: how long to hang before responding, in ms. */
  delayMs?: number;
  /** Keep the trigger armed after it fires (default: one-shot). */
  sticky?: boolean;
}

export interface ArmedTrigger {
  behavior: TriggerBehavior;
  options: TriggerOptions;
}

/** Payload to file a leave request against a cell. */
export interface RequestInput {
  employeeId: string;
  locationId: string;
  type: LeaveType;
  days: number;
}

/**
 * Lifecycle of a request the HCM owns. The employee submit creates it `pending`
 * (no balance change). The manager approve is the actual write: `accepted`
 * (decrements the base) or `rejected` (409). `denied` is a manager refusal with no
 * balance change. This is the source of truth for the manager queue.
 */
export type RequestStatus = "pending" | "accepted" | "denied" | "rejected";

export interface PendingRequest extends CellKey {
  id: string;
  days: number;
  status: RequestStatus;
  /** The cell base captured when the request was submitted (manager queue context). */
  balAtSubmit: number;
  createdAt: string;
  decidedAt?: string;
  /** Set when status === "rejected". */
  rejection?: ConflictReason;
}

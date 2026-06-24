// Client-facing contracts for the HCM. The domain types (CellKey, LeaveType,
// PendingRequest, …) are shared with the mock, which is the source of truth; the
// wire shapes below mirror what the route handlers return.
import {
  type CellKey,
  type ConflictReason,
  type LeaveType,
  type PendingRequest,
  type RequestInput,
  type RequestStatus,
  LEAVE_TYPES,
  isLeaveType,
} from "@/app/api/hcm/_lib/types";

export {
  type CellKey,
  type ConflictReason,
  type LeaveType,
  type PendingRequest,
  type RequestInput,
  type RequestStatus,
  LEAVE_TYPES,
  isLeaveType,
};

/** GET /api/hcm/balance */
export interface BalanceResponse {
  cell: { employeeId: string; locationId: string; type: LeaveType };
  base: number;
  updatedAt: string;
}

export interface CorpusCell {
  employeeId: string;
  locationId: string;
  type: LeaveType;
  base: number;
  updatedAt: string;
}

/** GET /api/hcm/corpus */
export interface CorpusResponse {
  cells: CorpusCell[];
  serverTime: string;
}

/** GET /api/hcm/requests */
export interface RequestsListResponse {
  requests: PendingRequest[];
}

/** POST /api/hcm/requests (create) and /requests/[id]/deny — both return { request }. */
export interface RequestEnvelope {
  request: PendingRequest;
}

/** POST /api/hcm/requests/[id]/approve — accepted (or lying-accepted) response. */
export interface ApproveResponse {
  request: PendingRequest;
  balance: number;
  status: "accepted";
}

/** A 409 body. */
export interface ConflictResponse {
  error: ConflictReason;
  status: "rejected";
}

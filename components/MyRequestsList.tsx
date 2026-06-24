"use client";

// The employee's own requests with status (TRD 3.5): pending / approved / failed /
// withdrawn. A pending request can be withdrawn (clears it in the mock; no balance
// change). Statuses come from the server, never invented.
import { useDenyRequest } from "@/lib/hooks/useDenyRequest";
import { usePendingRequests } from "@/lib/hooks/usePendingRequests";
import type { PendingRequest, RequestStatus } from "@/lib/hcm/contracts";
import styles from "./timeoff.module.css";

const STATUS: Record<RequestStatus, { label: string; cls: string }> = {
  pending: { label: "Pending", cls: styles.statusPending },
  accepted: { label: "Approved", cls: styles.statusAccepted },
  rejected: { label: "Failed", cls: styles.statusRejected },
  denied: { label: "Withdrawn", cls: styles.statusDenied },
};

function label(request: PendingRequest): string {
  if (request.status === "rejected" && request.rejection) {
    return `Failed: ${request.rejection.replace("_", " ")}`;
  }
  return STATUS[request.status].label;
}

export function MyRequestsList({ employeeId }: { employeeId: string }) {
  const requests = usePendingRequests({ employeeId });
  const deny = useDenyRequest();

  if (requests.isPending) {
    return <p className={styles.muted}>Loading requests…</p>;
  }
  const items = [...(requests.data ?? [])].reverse();
  if (items.length === 0) {
    return <p className={styles.muted}>No requests yet.</p>;
  }

  return (
    <ul className={styles.list}>
      {items.map((r) => (
        <li key={r.id} className={styles.listItem}>
          <span>
            {r.type} · {r.locationId.toUpperCase()} — {r.days} day(s)
          </span>
          <span className={styles.row}>
            <span className={`${styles.statusBadge} ${STATUS[r.status].cls}`}>
              {label(r)}
            </span>
            {r.status === "pending" && (
              <button
                type="button"
                className={`${styles.button} ${styles.buttonDanger}`}
                onClick={() => deny.mutate(r)}
                disabled={deny.isPending}
              >
                Withdraw
              </button>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

"use client";

// The manager's decision on one pending request (TRD 3.5 / 5.4). On open it does a
// FRESH per-cell re-read (the pessimistic commit): if the current base no longer
// covers the request, Approve is blocked and nothing is filed. Approve runs the HCM
// write + read-back (confirmed, or reconciling on a lie); a 409 surfaces as
// rejected. Deny clears it.
import { useApproveRequest } from "@/lib/hooks/useApproveRequest";
import { useBalanceQuery } from "@/lib/hooks/useBalanceQuery";
import { useDenyRequest } from "@/lib/hooks/useDenyRequest";
import { HcmConflictError } from "@/lib/hcm/client";
import type { CellKey, PendingRequest } from "@/lib/hcm/contracts";
import type { BannerMessage } from "./SessionBanner";
import styles from "./timeoff.module.css";

export function ApprovalCard({
  request,
  onDecision,
}: {
  request: PendingRequest;
  onDecision?: (banner: BannerMessage) => void;
}) {
  const cell: CellKey = {
    employeeId: request.employeeId,
    locationId: request.locationId,
    type: request.type,
  };
  const balance = useBalanceQuery(cell, { fresh: true }); // fresh re-read at commit
  const approve = useApproveRequest();
  const deny = useDenyRequest();

  const freshBase = balance.data?.base;
  const fits = freshBase !== undefined && freshBase >= request.days;
  const busy = approve.isPending || deny.isPending;
  const canApprove = balance.isSuccess && fits && !busy;

  const handleApprove = () => {
    approve.mutate(request, {
      onSuccess: (outcome) => {
        onDecision?.(
          outcome.requestState === "confirmed"
            ? {
                tone: "success",
                text: `Approved ${request.days}d for ${request.employeeId} — confirmed (balance ${outcome.balance}).`,
              }
            : {
                tone: "warning",
                text: `Approved but the read-back disagreed — needs review (reconciling).`,
              },
        );
      },
      onError: (error) => {
        const reason =
          error instanceof HcmConflictError ? error.reason : "unknown error";
        onDecision?.({
          tone: "error",
          text: `HCM rejected the write: ${reason.replace("_", " ")}.`,
        });
      },
    });
  };

  const handleDeny = () => {
    deny.mutate(request, {
      onSuccess: () =>
        onDecision?.({
          tone: "info",
          text: `Denied request for ${request.employeeId}.`,
        }),
    });
  };

  return (
    <div className={styles.approval}>
      <div className={styles.approvalHead}>
        <span>
          {request.employeeId} — {request.type} · {request.locationId.toUpperCase()}
        </span>
        <span>{request.days} day(s)</span>
      </div>
      <div className={styles.approvalMeta}>
        <span>bal @ submit: {request.balAtSubmit}</span>
        <span>
          fresh re-read:{" "}
          {balance.isPending
            ? "…"
            : balance.isError
              ? "unavailable"
              : freshBase}
        </span>
      </div>

      {balance.isSuccess && !fits && (
        <p className={styles.errorText}>
          No longer covers ({freshBase} &lt; {request.days}) — Approve blocked.{" "}
          <button
            type="button"
            className={styles.button}
            onClick={() => balance.refetch()}
          >
            Refresh
          </button>
        </p>
      )}

      <div className={styles.row}>
        <button
          type="button"
          className={`${styles.button} ${styles.buttonPrimary}`}
          onClick={handleApprove}
          disabled={!canApprove}
        >
          {approve.isPending ? "Approving…" : "Approve"}
        </button>
        <button
          type="button"
          className={`${styles.button} ${styles.buttonDanger}`}
          onClick={handleDeny}
          disabled={busy}
        >
          Deny
        </button>
      </div>
    </div>
  );
}

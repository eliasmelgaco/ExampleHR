"use client";

// The manager's queue (TRD 3.5), read from the mock's pending list. React Query
// only caches it — the mock is the source of truth. Empty until employees submit.
import { usePendingRequests } from "@/lib/hooks/usePendingRequests";
import { ApprovalCard } from "./ApprovalCard";
import type { BannerMessage } from "./SessionBanner";
import styles from "./timeoff.module.css";

export function PendingQueue({
  onDecision,
}: {
  onDecision?: (banner: BannerMessage) => void;
}) {
  const pending = usePendingRequests({ status: "pending" });

  if (pending.isPending) {
    return <p className={styles.muted}>Loading queue…</p>;
  }
  if (pending.isError) {
    return <p className={styles.errorText}>HCM unavailable — queue can&apos;t be read.</p>;
  }

  const items = pending.data ?? [];
  if (items.length === 0) {
    return <p className={styles.muted}>No pending requests.</p>;
  }

  return (
    <div className={styles.queue}>
      {items.map((request) => (
        <ApprovalCard
          key={request.id}
          request={request}
          onDecision={onDecision}
        />
      ))}
    </div>
  );
}

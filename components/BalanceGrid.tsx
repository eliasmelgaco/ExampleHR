"use client";

// One BalanceCard per employee cell (TRD 3.5). Hydrates via the corpus query and
// reads the pending layer from the requests query; displayed = base − pendingDays.
// Detects an upstream base increase across reconciles and surfaces it as a
// non-blocking balance-changed banner (TRD 5.3).
import { useEffect, useRef } from "react";
import { useCorpusQuery } from "@/lib/hooks/useCorpusQuery";
import { usePendingRequests } from "@/lib/hooks/usePendingRequests";
import { BalanceCard } from "./BalanceCard";
import { deriveCardState } from "@/lib/balance/cardState";
import { applyOptimistic, emptyLedger } from "@/lib/balance/optimisticReducer";
import { pendingForCell } from "@/lib/requests/pending";
import type { CellKey } from "@/lib/hcm/contracts";
import styles from "./timeoff.module.css";

export function BalanceGrid({
  employeeId,
  onBalanceChanged,
}: {
  employeeId: string;
  onBalanceChanged?: (text: string) => void;
}) {
  const corpus = useCorpusQuery();
  const pending = usePendingRequests({ employeeId, status: "pending" });
  const prevBases = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    if (!corpus.data) return;
    for (const cell of corpus.data.cells) {
      if (cell.employeeId !== employeeId) continue;
      const key = `${cell.locationId}::${cell.type}`;
      const prev = prevBases.current.get(key);
      if (prev !== undefined && cell.base > prev) {
        onBalanceChanged?.(
          `Balance updated: +${cell.base - prev} day(s) on ${cell.type} · ${cell.locationId.toUpperCase()}`,
        );
      }
      prevBases.current.set(key, cell.base);
    }
  }, [corpus.data, employeeId, onBalanceChanged]);

  if (corpus.isPending) {
    return <p className={styles.muted}>Loading balances…</p>;
  }
  if (corpus.isError) {
    return (
      <p className={styles.errorText}>HCM unavailable — balances can&apos;t be read.</p>
    );
  }

  const cells = (corpus.data?.cells ?? []).filter(
    (c) => c.employeeId === employeeId,
  );
  if (cells.length === 0) {
    return <p className={styles.muted}>No balances for this employee.</p>;
  }

  const pendingRequests = pending.data ?? [];

  return (
    <div className={styles.grid}>
      {cells.map((c) => {
        const cell: CellKey = {
          employeeId: c.employeeId,
          locationId: c.locationId,
          type: c.type,
        };
        const forCell = pendingForCell(pendingRequests, cell);
        let ledger = emptyLedger(c.base);
        for (const r of forCell) ledger = applyOptimistic(ledger, r.id, r.days);
        const vm = deriveCardState({
          phase: "ready",
          requestState: forCell.length > 0 ? "pendingOptimistic" : "idle",
          ledger,
          updatedAt: c.updatedAt,
        });
        return (
          <BalanceCard
            key={`${c.locationId}::${c.type}`}
            cell={cell}
            vm={vm}
          />
        );
      })}
    </div>
  );
}

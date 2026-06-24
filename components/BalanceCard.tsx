// BalanceCard — the unit of state (TRD 3.5 / §7). Presentational: it renders a
// CardViewModel (produced by deriveCardState in the data layer); it does NOT fetch
// or derive state itself. The visual vocabulary: solid border = confirmed by
// read-back, dashed = provisional delta, yellow highlight = upstream mutation,
// "as of HH:MM" = the cell's age.
import type { CardViewModel } from "@/lib/balance/cardState";
import type { CellKey } from "@/lib/hcm/contracts";
import styles from "./BalanceCard.module.css";

const TYPE_LABELS: Record<CellKey["type"], string> = {
  vacation: "Vacation",
  sick: "Sick",
  personal: "Personal",
};

function cx(...parts: Array<string | false | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

function formatAsOf(iso: string): string {
  return new Date(iso).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export interface BalanceCardProps {
  cell: CellKey;
  vm: CardViewModel;
}

export function BalanceCard({ cell, vm }: BalanceCardProps) {
  const isPlaceholder = vm.displayed === null; // loading | empty

  return (
    <article
      className={cx(
        styles.card,
        styles[vm.border],
        vm.highlight && styles.highlight,
        vm.conflicted && styles.conflicted,
      )}
      data-visual-state={vm.visualState}
    >
      <header className={styles.header}>
        <div className={styles.cell}>
          <span className={styles.cellType}>{TYPE_LABELS[cell.type]}</span>
          <span className={styles.cellMeta}>
            {cell.employeeId} · {cell.locationId.toUpperCase()}
          </span>
        </div>
        <span className={styles.badge} data-badge={vm.visualState}>
          {vm.badge}
        </span>
      </header>

      <div className={styles.body}>
        {isPlaceholder ? (
          <span className={styles.placeholder}>
            {vm.visualState === "loading" ? "…" : "—"}
          </span>
        ) : (
          <>
            <span className={styles.displayed}>{vm.displayed}</span>
            <span className={styles.unit}>days</span>
            {vm.was !== null && <span className={styles.was}>was {vm.was}</span>}
          </>
        )}
      </div>

      <footer className={styles.footer}>
        {vm.pending > 0 && (
          <span className={styles.pending}>−{vm.pending} pending</span>
        )}
        {vm.conflicted && (
          <span className={styles.conflictNote}>balance changed — at risk</span>
        )}
        {vm.asOf && (
          <time className={styles.asOf} dateTime={vm.asOf}>
            as of {formatAsOf(vm.asOf)}
          </time>
        )}
      </footer>
    </article>
  );
}

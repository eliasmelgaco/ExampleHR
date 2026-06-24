"use client";

// Employee view (TRD 3.5): balances grid + a "Request time off" modal + my
// requests, with a non-blocking session banner. The "logged-in" employee is a demo
// constant.
import { useCallback, useState } from "react";
import Link from "next/link";
import { CURRENT_EMPLOYEE } from "@/lib/demo";
import { SessionBanner, type BannerMessage } from "@/components/SessionBanner";
import { BalanceGrid } from "@/components/BalanceGrid";
import { RequestDialog } from "@/components/RequestDialog";
import { MyRequestsList } from "@/components/MyRequestsList";
import styles from "@/components/timeoff.module.css";

export default function TimeOffPage() {
  const [banner, setBanner] = useState<BannerMessage | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const handleBalanceChanged = useCallback(
    (text: string) => setBanner({ tone: "warning", text }),
    [],
  );
  const handleSubmitted = useCallback(
    () =>
      setBanner({
        tone: "info",
        text: "Request submitted — pending manager approval.",
      }),
    [],
  );

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1>Time-Off — {CURRENT_EMPLOYEE}</h1>
        <nav className={styles.nav}>
          <Link href="/">Home</Link>
          <Link href="/manager">Manager view</Link>
        </nav>
      </header>

      <SessionBanner banner={banner} onDismiss={() => setBanner(null)} />

      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <h2 className={styles.sectionTitle}>Balances</h2>
          <button
            type="button"
            className={`${styles.button} ${styles.buttonPrimary}`}
            onClick={() => setDialogOpen(true)}
          >
            + Request time off
          </button>
        </div>
        <BalanceGrid
          employeeId={CURRENT_EMPLOYEE}
          onBalanceChanged={handleBalanceChanged}
        />
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>My requests</h2>
        <MyRequestsList employeeId={CURRENT_EMPLOYEE} />
      </section>

      <RequestDialog
        employeeId={CURRENT_EMPLOYEE}
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onSubmitted={handleSubmitted}
      />
    </main>
  );
}

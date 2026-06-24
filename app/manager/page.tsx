"use client";

// Manager view (TRD 3.5): the pending queue read from the mock, each decided with a
// fresh re-read at commit (pessimistic). A banner reports each decision.
import { useState } from "react";
import Link from "next/link";
import { SessionBanner, type BannerMessage } from "@/components/SessionBanner";
import { PendingQueue } from "@/components/PendingQueue";
import styles from "@/components/timeoff.module.css";

export default function ManagerReviewPage() {
  const [banner, setBanner] = useState<BannerMessage | null>(null);

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1>Manager review</h1>
        <nav className={styles.nav}>
          <Link href="/">Home</Link>
          <Link href="/timeoff">Employee view</Link>
        </nav>
      </header>

      <SessionBanner banner={banner} onDismiss={() => setBanner(null)} />

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Pending requests</h2>
        <PendingQueue onDecision={setBanner} />
      </section>
    </main>
  );
}

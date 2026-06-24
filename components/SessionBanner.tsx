"use client";

// Non-blocking session banner (TRD 3.5): submitted / approved / rejected /
// balance-changed. Presentational — the page decides what message to show.
import styles from "./timeoff.module.css";

export type BannerTone = "info" | "success" | "error" | "warning";

export interface BannerMessage {
  tone: BannerTone;
  text: string;
}

const TONE_CLASS: Record<BannerTone, string> = {
  info: styles.bannerInfo,
  success: styles.bannerSuccess,
  error: styles.bannerError,
  warning: styles.bannerWarning,
};

export function SessionBanner({
  banner,
  onDismiss,
}: {
  banner: BannerMessage | null;
  onDismiss?: () => void;
}) {
  if (!banner) return null;
  return (
    <div className={`${styles.banner} ${TONE_CLASS[banner.tone]}`} role="status">
      <span>{banner.text}</span>
      {onDismiss && (
        <button
          type="button"
          className={styles.bannerClose}
          onClick={onDismiss}
          aria-label="Dismiss"
        >
          ×
        </button>
      )}
    </div>
  );
}

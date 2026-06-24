"use client";

// Request-time-off modal (replaces the inline form). Type × Location + days, with a
// real-time preview of the resulting balance (available → after). Submit is enabled
// only when the selection fits (after ≥ 0 — over-request blocked locally, TRD 8.1);
// Cancel is always available and clears the modal state.
import { useEffect, useRef, useState } from "react";
import { useCorpusQuery } from "@/lib/hooks/useCorpusQuery";
import { usePendingRequests } from "@/lib/hooks/usePendingRequests";
import { useSubmitRequest } from "@/lib/hooks/useSubmitRequest";
import { pendingDays } from "@/lib/requests/pending";
import type { CorpusCell, LeaveType } from "@/lib/hcm/contracts";
import styles from "./timeoff.module.css";

const TYPE_LABELS: Record<LeaveType, string> = {
  vacation: "Vacation",
  sick: "Sick",
  personal: "Personal",
};

export function RequestDialog({
  employeeId,
  open,
  onClose,
  onSubmitted,
}: {
  employeeId: string;
  open: boolean;
  onClose: () => void;
  onSubmitted: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const corpus = useCorpusQuery();
  const pending = usePendingRequests({ employeeId, status: "pending" });
  const submit = useSubmitRequest();

  const [type, setType] = useState<LeaveType | "">("");
  const [location, setLocation] = useState("");
  const [days, setDays] = useState(1);

  const cells = (corpus.data?.cells ?? []).filter(
    (c) => c.employeeId === employeeId,
  );
  const types = [...new Set(cells.map((c) => c.type))];
  const currentType: LeaveType | "" = type || types[0] || "";
  const locations = cells
    .filter((c) => c.type === currentType)
    .map((c) => c.locationId);
  const currentLocation =
    location && locations.includes(location) ? location : locations[0] ?? "";

  const selectedCell: CorpusCell | undefined = cells.find(
    (c) => c.type === currentType && c.locationId === currentLocation,
  );

  // Drive the native <dialog> from the `open` prop.
  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    else if (!open && el.open) el.close();
  }, [open]);

  const reset = () => {
    setType("");
    setLocation("");
    setDays(1);
  };
  const handleCancel = () => {
    reset();
    onClose();
  };

  const available = selectedCell
    ? selectedCell.base -
      pendingDays(pending.data ?? [], {
        employeeId,
        locationId: selectedCell.locationId,
        type: selectedCell.type,
      })
    : 0;
  const validDays = Number.isFinite(days) && days > 0;
  const requesting = validDays ? days : 0;
  const after = available - requesting;
  const hcmDown = corpus.isError;
  const canSubmit =
    !!selectedCell && validDays && after >= 0 && !hcmDown && !submit.isPending;

  const handleSubmit = () => {
    if (!selectedCell || !canSubmit) return;
    submit.mutate(
      {
        employeeId,
        locationId: selectedCell.locationId,
        type: selectedCell.type,
        days,
      },
      {
        onSuccess: () => {
          reset();
          onSubmitted();
          onClose();
        },
      },
    );
  };

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      onCancel={(e) => {
        e.preventDefault();
        handleCancel();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) handleCancel();
      }}
    >
      <form
        className={styles.dialogBody}
        onSubmit={(e) => {
          e.preventDefault();
          handleSubmit();
        }}
      >
        <h3 className={styles.dialogTitle}>Request time off</h3>

        <div className={styles.dialogRow}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="rt-type">
              Type
            </label>
            <select
              id="rt-type"
              className={styles.select}
              value={currentType}
              onChange={(e) => {
                setType(e.target.value as LeaveType);
                setLocation("");
              }}
              disabled={hcmDown}
            >
              {types.map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor="rt-loc">
              Location
            </label>
            <select
              id="rt-loc"
              className={styles.select}
              value={currentLocation}
              onChange={(e) => setLocation(e.target.value)}
              disabled={hcmDown}
            >
              {locations.map((l) => (
                <option key={l} value={l}>
                  {l.toUpperCase()}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor="rt-days">
              Days
            </label>
            <input
              id="rt-days"
              className={styles.input}
              type="number"
              min={1}
              value={Number.isNaN(days) ? "" : String(days)}
              onChange={(e) => setDays(e.target.valueAsNumber)}
              disabled={hcmDown}
            />
          </div>
        </div>

        <div className={styles.preview}>
          <div className={styles.previewRow}>
            <span className={styles.previewLabel}>Requesting</span>
            <span className={styles.previewValue}>
              {requesting} {requesting === 1 ? "day" : "days"}
            </span>
          </div>
          <div className={styles.previewRow}>
            <span className={styles.previewLabel}>Available now</span>
            <span className={styles.previewValue}>
              {available} →{" "}
              <span className={after < 0 ? styles.previewNegative : undefined}>
                {after}
              </span>
            </span>
          </div>
        </div>

        {hcmDown && (
          <p className={styles.errorText}>HCM unavailable — requests are paused.</p>
        )}
        {!hcmDown && validDays && after < 0 && (
          <p className={styles.errorText}>
            {requesting} exceeds your {available} available.
          </p>
        )}

        <div className={styles.dialogActions}>
          <button
            type="button"
            className={styles.button}
            onClick={handleCancel}
          >
            Cancel
          </button>
          <button
            type="submit"
            className={`${styles.button} ${styles.buttonPrimary}`}
            disabled={!canSubmit}
          >
            {submit.isPending ? "Submitting…" : "Submit request"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

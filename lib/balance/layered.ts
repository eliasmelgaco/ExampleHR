// The layered balance model (TRD 5.2 / 5.4). What the user sees is
// `base − pending`, never a single flattened number. The base comes from the HCM;
// pending is the local optimistic delta. The two are kept apart so an upstream
// base change and a local request never trample each other.

export interface DisplayedBalance {
  displayed: number;
  /** True when the decrement would go negative — we refuse to apply it. */
  conflicted: boolean;
}

/**
 * displayed = base − pending, with the hard clamp from TRD 5.4: if the result
 * would be negative, do NOT apply the decrement — show the base and flag the cell
 * as conflicted. Never returns a negative number. (CT-1, CT-2)
 */
export function computeDisplayed(
  base: number,
  pendingDays: number,
): DisplayedBalance {
  if (base - pendingDays < 0) {
    return { displayed: base, conflicted: true };
  }
  return { displayed: base - pendingDays, conflicted: false };
}

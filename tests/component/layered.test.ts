// CT-1 / CT-2 (TRD 6.4 / 5.4): the layered display with the never-negative clamp.
import { describe, it, expect } from "vitest";
import { computeDisplayed } from "@/lib/balance/layered";

describe("computeDisplayed", () => {
  it("CT-2: displays base − pending", () => {
    expect(computeDisplayed(10, 2)).toEqual({ displayed: 8, conflicted: false });
  });

  it("CT-1: clamps to base + conflicted when it would go negative (never −1)", () => {
    expect(computeDisplayed(1, 2)).toEqual({ displayed: 1, conflicted: true });
  });

  it("zero pending leaves the base untouched", () => {
    expect(computeDisplayed(5, 0)).toEqual({ displayed: 5, conflicted: false });
  });

  it("an exact-zero result is allowed (not conflicted)", () => {
    expect(computeDisplayed(2, 2)).toEqual({ displayed: 0, conflicted: false });
  });
});

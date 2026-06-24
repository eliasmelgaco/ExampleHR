import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Unmount React trees between tests (RTL's auto-cleanup only self-registers when
// vitest `globals` is enabled; we import explicitly, so wire it here).
afterEach(() => {
  cleanup();
});

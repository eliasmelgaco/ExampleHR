# CLAUDE.md — ExampleHR Time-Off Frontend

The specification for this project is **`TRD.md`**. Read the relevant section
before implementing anything. This file is the rules; the TRD is the design.

---

## TIER 1 — Hard rules (never violate)

1. **The TRD is the source of truth.** Before writing code for a feature, open and
   read the matching TRD section. Do not invent behavior the TRD doesn't describe.
2. **Never invent dependencies.** The stack is fixed (see below). Don't add
   libraries, state managers, or data-fetching tools beyond it without asking.
3. **The core invariant:** never show "approved" until the HCM read-back confirms.
   An optimistic update is always shown as **pending**, never as approved.
   (TRD 3.1) Breaking this is a failure.
4. **Never display a negative balance.** If `base − pending < 0`, do not apply the
   decrement: show the base and flag the request as conflicted. (TRD 5.4)
5. **Balance is layered.** Displayed = base − pending, kept in two layers, never a
   single flattened number. Invalidating the base never clears pending. (TRD 5.1, 5.2)
6. **State names must match the TRD exactly:** `idle`, `pendingOptimistic`,
   `confirmed`, `rolledBack`, `reconciling`, `inDoubt`, `retryExhausted`,
   `conflicted`. (TRD 3.2) Use these literal strings in code and stories.
7. **Definition of done:** a task is not done until ESLint passes and the relevant
   tests pass. Run them before saying a task is complete.

---

## Stack (fixed)

- Next.js (App Router) — app + mock HCM route handlers
- TanStack Query (React Query) — data fetching, optimistic updates, per-cell cache
- Storybook — one story per UI state
- In-memory mock HCM — no database
- ESLint
- Pin dependency versions (use the lockfile; reproducible builds)

---

## Build order (one phase at a time; verify before moving on)

1. **Mock HCM** (TRD 3.4) — the three endpoints + the four triggers (bonus, silent
   failure, conflict, silence). Everything depends on this.
2. **Data layer** (TRD 3.3, 5.1) — query keys per cell, the optimistic reducer,
   the layered base/pending model, the corpus-vs-cell read strategy.
3. **BalanceCard + the 12 states** (TRD 7) — the unit of state, with a Storybook
   story per state and the visual vocabulary (solid / dashed / yellow).
4. **Employee view + Manager view** (TRD 3.5) — the component tree.
5. **Tests** (TRD 6.4) — the 3 integration cases (IT-1..3), the 5 component cases
   (CT-1..5), and the Storybook interaction tests.
6. **Wire-up** — coverage report + Storybook runnable with a single command.

---

## Conventions

- Read timeout 10s, write timeout 60s. (TRD 5.6)
- Use per-cell read for authoritative points (read-back after write, manager
  commit re-read); use batch corpus for hydration + periodic reconciliation. (TRD 5.1)
- Over-request in the form is blocked locally. (TRD 8.1)
- Manager commit re-reads the cell fresh before filing; blocks if it doesn't fit. (TRD 5.4)

---

## Commands

```bash
npm run dev             # app
npm run storybook       # Storybook
npm run test            # unit + component tests
npm run test-storybook  # Storybook interaction tests
npm run lint            # ESLint
```

---

## Workflow

- For any non-trivial task (3+ steps or an architectural decision), produce a plan
  before editing. If something goes sideways, stop and re-plan.
- After finishing a phase, run ESLint + the tests for that phase before continuing.
- If the TRD is ambiguous on a point, ask instead of guessing.
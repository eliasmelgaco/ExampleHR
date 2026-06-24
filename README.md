# ExampleHR — Time-Off Frontend

Frontend for the ExampleHR time-off module. Employees view per-cell balances and
submit leave requests; managers review and approve/deny against the balance valid
at the moment of decision. The HCM (Workday/SAP) is the source of truth — this app
stays fast and honest on top of a system it does not control.

Design rationale, state machine, reconciliation model, and test strategy live in
the TRD:

- [`TRD.md`](./TRD.md) — the source of truth for the design.
- [`CLAUDE.md`](./CLAUDE.md) — the build rules / invariants.

---

## Stack (pinned)

- **Next.js 16** (App Router) — app + mock HCM route handlers
- **React 19**
- **TanStack Query 5** (React Query) — data fetching, optimistic updates, per-cell cache
- **Storybook 10** (`@storybook/nextjs`) — every meaningful UI state as a story
- **Vitest 4** + React Testing Library — unit / component / integration tests
- **`@storybook/test-runner`** (Playwright) — Storybook interaction tests
- **ESLint 9** (flat config) · **TypeScript 5**
- **In-memory mock HCM** — no database

Versions are pinned exactly in `package.json` and frozen in `package-lock.json`
(reproducible builds).

---

## Getting started

```bash
npm install

npm run dev
# → http://localhost:3000
#   /          landing
#   /timeoff   employee view (balances, "Request time off" modal, my requests)
#   /manager   manager review (pending queue, approve/deny)
```

---

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Next dev server |
| `npm run build` | production build (also typechecks) |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run test` | unit + component + integration tests (Vitest) |
| `npm run coverage` | tests with a coverage report |
| `npm run verify` | **one-shot gate**: lint + typecheck + coverage + build |
| `npm run storybook` | Storybook dev → http://localhost:6006 |
| `npm run build-storybook` | static Storybook → `storybook-static/` |
| `npm run test-storybook` | Storybook interaction tests (against a running Storybook) |
| `npm run test-storybook:ci` | build + serve + run the interaction tests (single command) |

---

## ▶️ Storybook (deliverable)

The challenge requires a **running Storybook**, deployed or runnable with a single
command. The single-command local run is wired and is the primary deliverable:

```bash
npm run storybook          # interactive, http://localhost:6006
npm run test-storybook:ci  # builds, serves, and runs every story's play() test
```

`TimeOff/BalanceCard` holds the **12-state matrix** (TRD §7) plus a
`SubmitTransition` interaction story.

> **Optional — deploy:** `npm run build-storybook` outputs a static site to
> `storybook-static/` which can be deployed to Chromatic (`npx chromatic
> --project-token=<TOKEN>`) or Vercel. Not deployed here (needs your token); paste a
> live URL here if you publish it.

---

## Tests

Three layers, each guarding a different kind of regression (defended in TRD §6):

- **Component (CT-1..5)** — pure logic: the `base − pending` clamp (never negative),
  the badge mapping, the "was 10" disappearing on confirm, the optimistic reducer.
  → `tests/component/`
- **Integration (IT-1..3)** — the three lifecycle transitions worth the expensive
  guard, run against the real mock: the HCM that **lies** (read-back mismatch →
  reconcile), that **changes** underneath (manager re-read blocks a stale approval),
  and that **rejects** (409 → rollback, no ghost balance). → `tests/integration/`
- **Storybook interaction** — the 12 states render correctly + `clicking Submit →
  optimistic-pending`. → `stories/BalanceCard.stories.tsx`

```bash
npm run coverage           # CT + IT with a coverage report
npm run test-storybook:ci  # the 12 states + interaction
```

---

## Mock HCM

The mock simulates the real HCM's behaviors as Next.js route handlers with
**in-memory** state (no database). See TRD §3.4.

Reads:
- `GET  /api/hcm/balance?employeeId&locationId&type` — authoritative per-cell read
- `GET  /api/hcm/corpus` — all cells at once (hydration + reconciliation)
- `GET  /api/hcm/requests?status&employeeId` — the request queue

Pipeline (the write happens at the manager's commit):
- `POST /api/hcm/requests` — employee submit: creates a **pending** request (no
  balance change)
- `POST /api/hcm/requests/[id]/approve` — manager commit: the HCM write
  (decrement + read-back); where the failure triggers fire
- `POST /api/hcm/requests/[id]/deny` — clears a pending request

Test/dev control plane — `POST /api/hcm/control` `{ action }`:
- `reset` · `arm` (behavior: `lie` | `conflict` | `silence`) · `bonus` · `setBase`
- `GET /api/hcm/control` dumps the store.

The four forced behaviors (anniversary **bonus**, silent failure / **lie**,
**conflict** 409, **silence**/timeout) are armed deterministically — never random.

---

## Architecture (see TRD for the full reasoning)

- **Layered balance** — displayed = `base − pending`, kept in two layers (HCM base
  vs local optimistic pending), never flattened; a base refetch never clears pending.
- **Optimistic in display, pessimistic in the promise** — an optimistic update is
  shown as **pending**, never "approved"; `confirmed` only after the read-back
  matches. The **employee** is optimistic (instant pending); the **manager** is
  pessimistic (a fresh re-read at commit that blocks if the balance no longer fits).
- **Request state machine** — `lib/stateMachine.ts` (idle · pendingOptimistic ·
  confirmed · rolledBack · reconciling · inDoubt · retryExhausted · conflicted).
- **Real-time = polling** — background refetch / reconciliation via React Query, not
  WebSocket (the HCM exposes only reads).

---

## Project structure

```
app/
  page.tsx                landing
  timeoff/page.tsx        employee view
  manager/page.tsx        manager view
  providers.tsx           QueryClientProvider
  api/hcm/                in-memory mock HCM
    _lib/{types,store}.ts   domain types + the singleton store + triggers
    balance/ corpus/ requests/ requests/[id]/approve/ requests/[id]/deny/ control/

lib/
  queryKeys.ts            per-cell + corpus + requests keys
  queryClient.ts          QueryClient defaults (staleTime, reconcile interval, backoff)
  hcm/{contracts,client}.ts   wire types + fetch client (10s/60s timeouts, typed errors)
  balance/{layered,cardState,optimisticReducer}.ts   the layered model + 12-state view model
  requests/{pending,approveOutcome}.ts               pending-list helpers + read-back resolver
  stateMachine.ts         the request lifecycle
  hooks/                  useBalanceQuery, useCorpusQuery, usePendingRequests,
                          useSubmitRequest, useApproveRequest, useDenyRequest

components/               BalanceCard, BalanceGrid, RequestDialog, SessionBanner,
                          MyRequestsList, PendingQueue, ApprovalCard
stories/                  the 12-state matrix + interaction
tests/                    component/ (CT-1..5) + integration/ (IT-1..3)
```

---

## Notes

- Built with agentic development, one phase at a time: the TRD and test cases are
  the specification; the implementation is generated from them.
- Balances are per employee × location × type; a single employee has several rows.
- The "logged-in" employee on `/timeoff` is a demo constant (`emp-ana`, a seed
  identity).
```

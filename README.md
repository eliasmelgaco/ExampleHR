# ExampleHR — Time-Off Frontend

Frontend for the ExampleHR time-off module. Employees view per-cell balances and
submit leave requests; managers review and approve/deny with the balance valid at
the moment of decision. The HCM (Workday/SAP) is the source of truth — this app
stays fast and honest on top of a system it does not control.

Design rationale, state machine, reconciliation model, and test strategy are in
the TRD:
- [`TRD.md`](./TRD.md)

---

## Stack

- **Next.js (App Router)** — app + mock HCM route handlers
- **TanStack Query (React Query)** — data fetching, optimistic updates, per-cell cache
- **Storybook** — every meaningful UI state as a story
- **In-memory mock HCM** — test harness (no database)
- **ESLint** — lint

---

## Getting started

```bash
# install
npm install

# run the app (Next.js dev server)
npm run dev
# → http://localhost:3000
```

---

## ▶️ Storybook  (deliverable — don't skip)

The challenge requires a **running Storybook**, either deployed or runnable with a
single command. Both are covered here.

### Run locally (single command)

```bash
npm run storybook
# → http://localhost:6006
```

### Deploy  ⬅️ TODO before submitting

Deploy Storybook so the evaluator can open it without cloning. Pick one:

- **Chromatic** (recommended — also runs visual regression):
  ```bash
  npx chromatic --project-token=<TOKEN>
  ```
  Deployed URL: `__FILL_IN__`

- **Vercel** (build Storybook as a static site, deploy the output):
  ```bash
  npm run build-storybook   # outputs to storybook-static/
  # then deploy storybook-static/ to Vercel
  ```
  Deployed URL: `__FILL_IN__`

> Reminder: paste the live Storybook URL here and at the top of the submission
> before sending.

---

## Tests

```bash
# unit + component tests
npm run test

# Storybook interaction tests
npm run test-storybook

# coverage report
npm run test -- --coverage
```

Test strategy (which layer guards which regression, and why) is defended in the
TRD, section 6.

---

## Mock HCM

The mock simulates the real HCM's behaviors as Next.js route handlers with
in-memory state. See TRD section 3.4 for the full contract.

- `GET  /api/hcm/balance?employeeId&locationId&type` — authoritative per-cell read
- `POST /api/hcm/requests` — file a request (200-correct / 200-lying / 409 / hang)
- `GET  /api/hcm/corpus` — all cells at once (hydration + reconciliation)

Failure modes can be forced for tests and stories: anniversary bonus, silent
failure (200 but wrong), conflict (409), and silence (timeout).

---

## Project structure

```
app/              Next.js App Router (pages + /api/hcm mock routes)
components/        BalanceCard, BalanceGrid, RequestForm, ApprovalCard, ...
lib/              query keys, optimistic reducer, reconciliation
stories/          Storybook stories (the 12-state matrix)
tests/            component + integration tests
```

---

## Notes

- Built with agentic development: the TRD and test cases are the specification;
  the implementation is generated from them.
- Balances are per employee × location × type; a single employee has several rows.
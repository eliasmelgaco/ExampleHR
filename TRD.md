# TRD — Time-Off Frontend (ExampleHR)

---

## 1. Problem

ExampleHR has a time-off module that is the interface where employees view their
balances and request leave. The problem is that ExampleHR does not own this data —
the owner is the HCM (Workday, SAP), an external system we don't control.

The core tension: the UI needs to feel fast (instant feedback when an employee
requests leave), but the correct numbers live in the HCM. If I show "10 days" and
the employee requests 2 days, I have to respond immediately — except the HCM may reject
it, or the number may already be wrong because the HCM changed the balance seconds
ago.

Two rules I cannot break:
- The employee must never see "approved" and then "denied."
- The manager needs to approve against the balance that is valid at that moment,
  not from minutes ago.

What makes it hard:
- The HCM changes balances on its own (work-anniversary bonus, start of the year),
  underneath an open session.
- The HCM has a per-cell read (employee × location) — this is the authoritative
  read.
- The HCM has a batch corpus endpoint — good for hydrating and reconciling, but
  expensive.
- The HCM doesn't always return an error when it should. A "success" can be wrong.
  So I have to assume a success response can lie, and design so that a
  late-arriving contradiction is recoverable.
- Balance is per employee × location. A single person has multiple rows.

In short: the UI has to be optimistic enough to feel instant, and honest enough to
never assert as true what the HCM hasn't confirmed yet.

---

## 2. The challenges

Each of these is a concrete problem the data layer and the UI need to solve. It's
not just "the HCM is difficult" — it's the reason each case is hard to get right on
the frontend.

**The balance changes underneath the user.** The HCM grants an anniversary bonus
or resets at the start of the year without notice. If the app is already open, the
number on screen goes stale on its own. The hard part: I need to detect the change
and reflect it without startling the user — and without trampling an action they
already started.

**The authoritative read is per cell, not global.** The HCM reads one cell at a
time in real time (employee × location). It's the reliable number, but it's
pointwise — knowing one cell is correct says nothing about the others. Each row
has its own "age."

**Full reconciliation is expensive.** There's the batch corpus endpoint, which
brings everything. Good for hydrating at startup and for reconciling every so
often, but too expensive to call at every moment. I have to decide when it's worth
paying for it instead of reading cell by cell.

**The HCM's success isn't trustworthy.** It usually rejects correctly
(insufficient balance, invalid dimension), but not always. A "success" response
can be wrong. This forces me to treat every success as provisional until
confirmed, and to design so that a late-arriving contradiction is recoverable —
without ever having promised something that gets reversed.

**Balance is multidimensional.** Each employee has multiple rows (one per
location, per type). It's not "one person's balance" — it's a matrix of cells, each
with its own state. The UI and the cache have to think per cell, not per person.

---

## 3. Proposed solution

### 3.1 Optimistic vs Pessimistic

**Decision: optimistic in display, pessimistic in the promise.**

The first thing I realized is that "optimistic" was doing two different jobs in my
head, and separating the two solves almost everything. One thing is *display* —
updating the screen immediately, before the HCM confirms. Another is the *promise*
— what I assert to the user as true. The rule "never say approved and then denied"
is about the promise, not about the pixel.

This unlocks the tension between speed and honesty. I can be optimistic in display
— when the employee requests 2 days, I show the balance dropping from 10 to 8
immediately — as long as I show it as **pending**, never as approved. If I show
"8, pending" and the HCM rejects, I didn't lie: it was just "your request didn't
go through," which is recoverable. But if I show "8, approved" and the HCM rejects,
I broke the promise. So optimism serves to hide latency, not to assert truth. The
thing I'm pessimistic about is the assertion, not the screen.

And it doesn't stop at rejection: because of the "success can be wrong" challenge,
not even a confirmed state is eternal. Even an already-confirmed state needs to be
revisable gracefully, because a background reconciliation can contradict it later.

The choice also isn't uniform across the app — it changes with the persona. For
the **employee**, the cost of a rollback is low: a "pending" disappears, and life
goes on. So there I'm quite optimistic. For the **manager**, approving against a
wrong balance is expensive — they need the number valid at the moment of approval,
not from minutes ago. So at the approval commit I'm more pessimistic: I do a fresh
read of the cell before committing, and if the number doesn't cover the request, I
block instead of filing. Same principle, different weights: optimistic in the
employee's feedback, pessimistic in the manager's commit.

### 3.2 Request lifecycle (state machine)

The whole reconciliation revolves around an individual request moving through
states. I modeled it as a state machine because each transition is a point where
something can go right or wrong — being explicit about the transitions is what
keeps me from forgetting a case. The states map almost 1:1 to the stories in
section 7. I split it into two diagrams: the happy path (the normal track) and the
failure detours.

**Happy path**

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> pendingOptimistic: submit / apply delta, store previous, show pending
    pendingOptimistic --> confirmed: HCM 200 and read-back matches
    confirmed --> [*]
```

- `idle → pendingOptimistic`: on submit, I apply the delta immediately, store the
  previous value (so I can revert) and show the balance as pending.
- `pendingOptimistic → confirmed`: the HCM accepts and the read-back confirms the
  new value. Only here does the number become authoritative and the request become
  "approved."
- The normal path is exactly this: three steps. All the complexity below are
  detours off this track.

**Failure & recovery**

```mermaid
stateDiagram-v2
    pendingOptimistic --> rolledBack: HCM 409 rejects
    pendingOptimistic --> reconciling: HCM 200 but read-back mismatch
    pendingOptimistic --> inDoubt: HCM no response / timeout
    pendingOptimistic --> conflicted: reconcile lowers base, negative rebase
    inDoubt --> confirmed: retry and read-back matches
    inDoubt --> rolledBack: retry rejected
    inDoubt --> retryExhausted: backoff exhausted (5 of 5)
    retryExhausted --> inDoubt: manual refresh
    conflicted --> confirmed: HCM still accepts
    conflicted --> rolledBack: HCM rejects
    conflicted --> idle: withdraw
    confirmed --> reconciling: later read disagrees
    rolledBack --> pendingOptimistic: user retries
    reconciling --> pendingOptimistic: re-submit
    reconciling --> idle: discard
```

- **`rolledBack` (clear rejection, 409):** the HCM refuses explicitly. I revert to
  the stored value, the request becomes failed/retry, the user can re-submit.
- **`reconciling` (lying success):** the HCM says 200 but the read-back doesn't
  match. I treat it as unconfirmed, show the mismatch; the user re-submits or
  discards.
- **`inDoubt` (silence/timeout):** the HCM doesn't respond. It stays "no ack" with
  the last known value, retrying with backoff. It resolves to `confirmed` or
  `rolledBack` when the HCM comes back; if the backoff runs out, it becomes
  `retryExhausted` (auto-retry stops, manual refresh only).
- **`conflicted` (collision / negative rebase):** a background mutation lowers the
  base while the request is pending and base − pending would go negative. I don't
  apply the delta, I mark "at risk"; the user does a withdraw or lets the HCM
  decide.
- **Late contradiction (`confirmed → reconciling`):** even a confirmed state can
  regress if a later read disagrees. That's what makes "approved" recoverable
  instead of a permanent lie.
- **Return edges:** `rolledBack` and `reconciling` go back to `pendingOptimistic`
  when the user retries; `retryExhausted` goes back to `inDoubt` on manual refresh.

### 3.3 Data layer

**Choice: TanStack Query (React Query).**

I chose React Query because it already handles out of the box almost everything
the layered model needs, and it lets me focus on the reconciliation logic instead
of rewriting cache by hand. Specifically:

- **Query key per cell.** Since balance is per employee × location × type, each
  cell is its own query, with a key like
  `['balance', employeeId, locationId, type]`. This gives exactly what section 2
  asks for: each cell has its own age, its own loading/stale state, and I
  invalidate one without touching the others.
- **Optimistic updates with rollback.** The `onMutate`/`onError`/`onSettled`
  hooks are the native mechanism to apply the delta immediately, store the
  previous value, and revert on failure — it's the `pendingOptimistic →
  rolledBack` path from the state machine, without me inventing anything.
- **Background refetch.** `staleTime`, `refetchInterval`, and refetch on window
  focus give me periodic reconciliation for free.

**Real time = polling, not WebSocket.** The "real time" feel (catching the
anniversary bonus that changed the balance underneath) comes from background
refetch, not from a socket. I considered WebSocket and discarded it for a simple
reason: the HCM is an external system (Workday/SAP) that ExampleHR doesn't control,
and it doesn't expose push — only the two reads (real-time cell and batch corpus).
WebSocket presupposes a server pushing events, which doesn't exist here. Polling
with `refetchInterval` is what the HCM's reality allows, and React Query already
ships that configured.

**Alternative considered — SWR.** SWR covers the basics (cache, revalidation on
focus), but optimistic mutation with rollback and granular invalidation are more
manual in it. Since the heart of this app is precisely the optimistic-with-reversal
cycle and per-cell reconciliation, I preferred the tool that treats this as a
first-class citizen. For a simple read app, SWR would be enough; for this one, it
avoids reimplementing by hand the optimistic rollback, the per-key invalidation,
and the race control between refetch and mutation — which is where the bugs live.

### 3.4 Mock HCM

The real HCM (Workday/SAP) is inaccessible, so I built a fake one as a test
harness: Next.js route handlers (App Router) with in-memory storage. In-memory and
not a database because the mock's job is to simulate behavior (silent failure,
conflict, bonus on a timer), not to persist data — a database here would be
unnecessary overhead.

**Endpoints:**
- `GET /api/hcm/balance?employeeId&locationId&type` — authoritative per-cell read.
- `POST /api/hcm/requests` — files a request; may respond 200-correct, 200-lying,
  409-conflict, or hang (timeout).
- `GET /api/hcm/corpus` — all cells at once, for hydration and reconciliation.
  Expensive.

**Triggers** (force the bad behavior on purpose, to feed the tests):
- Anniversary bonus: raises a cell's base (timer or trigger route).
- Silent failure: 200 with a value that doesn't match the read-back.
- Conflict: 409 for insufficient balance or invalid dimension.
- Silence: doesn't respond, or delays beyond the timeout.

Each trigger exists to enable a specific test case or story (see 6.4).

### 3.5 Component tree

The tree comes straight from the mockups. The central piece is the `BalanceCard`:
it is the unit of state, where the 12 states from section 7 live (status badge,
"as of HH:MM", the visual vocabulary of border/dashed/highlight).

```
<TimeOffPage>            (employee)
  <SessionBanner>        — submitted / rejected / balance-changed (non-blocking)
  <BalanceGrid>          — one <BalanceCard> per cell (employee × location × type)
    <BalanceCard>        — The unit of state (the 12 states from section 7)
  <RequestForm>          — submit leave
  <MyRequestsList>       — item per request, with status (pending / failed·retry / approved)

<ManagerReviewPage>      (manager)
  <PendingQueue>         — queue of pending requests
  <ApprovalCard>         — decision with a fresh re-read at commit (mockup 2.2/2.3)
```

**What data each one depends on:**
- `BalanceCard` → a query `['balance', employeeId, locationId, type]`. This is
  what gives each cell its own state.
- `RequestForm` → the create-request mutation (`onMutate` applies the optimistic
  delta; `onError` reverts).
- `MyRequestsList` → the state of the requests (pending/confirmed/rolledBack/etc.
  from the 3.2 machine).
- `PendingQueue` → query of the pending list.
- `ApprovalCard` → fresh re-read of the cell at the moment of the decision + the
  approve mutation. This is where 3.1 becomes code: pessimistic at the manager's
  commit.
- `SessionBanner` → reacts to reconciliation events (balance-changed) and to
  mutation results (submitted/rejected).

---

## 4. Alternatives considered

These are the alternatives I evaluated and discarded. The full reasoning for each
is in the indicated section; here is the summary.

- **WebSocket** (instead of polling) — discarded: the HCM is external and doesn't
  push events, it only exposes reads. Detail in 3.3.
- **Pure pessimistic update** (waiting for the HCM before showing anything) —
  discarded: it blocks the employee's feedback, who needs an instant response.
  Detail in 3.1.
- **SWR** (instead of React Query) — discarded: it covers cache and revalidation,
  but optimistic mutation with rollback and granular invalidation are more manual,
  and those are the heart of the app. Detail in 3.3.
- **Database in the mock** (instead of in-memory) — discarded: the mock only
  simulates behavior, it doesn't persist data; a database would be unnecessary overhead.
  Detail in 3.4.

---

## 5. Cache invalidation and reconciliation

This is the hardest part of the app, and it all revolves around one idea:
separating what the HCM controls from what the user controls.

### 5.1 Read and invalidation strategy: corpus vs cell

Before the layered model, I need to decide *when* I go to the HCM and *via which*
of the two reads. The two have opposite costs, so I use each for a purpose.

The **batch corpus** (`GET /api/hcm/corpus`) is expensive, but brings every cell
at once. I use it for breadth: at initial hydration, when the app opens (one call
fills the whole grid), and in periodic background reconciliation sweeps, to catch
upstream mutations that touch many cells at once — the anniversary bonus, the
start-of-year reset. To check many cells, one corpus call beats N cell-by-cell
reads.

The **per-cell read** (`GET /api/hcm/balance?...`) is the authoritative read of a
single cell. I use it for depth, at the points where the correctness of a specific
cell matters at an exact moment: the read-back after a write (confirming the write
landed, for that cell), the manager's fresh re-read at commit (the cell being
approved), and the on-demand refetch of a single cell (retry, focus). What I don't
do is use the corpus to check a single cell (wasteful) or fire N per-cell reads for
a general refresh (pointless network cost).

**When a cell is invalidated/refetched.** Invalidation combines three triggers:
- Time: `staleTime` + `refetchInterval` revalidate in the background, and refetch
  on focus revalidates when the user returns to the tab.
- Event: after a mutation (`onSettled`), I invalidate the affected cell to confirm
  via read-back; and when a reconciliation sweep detects drift, I update that
  cell's base.
- Manual: the "Retry now" of the degraded state and the manual refresh after a
  retry-exhausted state.

One point that ties in with 5.5: invalidating the base layer **never** clears the
pending layer. A refetch or a reconciliation replaces only the base; the optimistic
delta is re-applied on top (rebase). So invalidation is safe even with a request in
flight.

### 5.2 Layered model

The base balance (which comes from the HCM) and the pending requests (local,
optimistic) live in separate layers. What appears on screen is `base − pending`,
never a single number stored flattened. The reason: the two things change for
different reasons and at the same time — the HCM touches the base (bonus, reset),
the employee touches the pending items (requests). If I stored a single number,
each change on one side would trample the other. In layers, the bonus touches only
the base and the pending request stays intact on top.

### 5.3 Balance goes up underneath (anniversary bonus)

When the HCM grants a bonus, I update only the base layer and don't touch the
pending request. A non-blocking banner notifies ("Balance updated: +2 days,
anniversary bonus"). There's nothing to revalidate — the request just got more
slack. The employee understands where the new number came from without being
interrupted.

### 5.4 Balance goes down underneath, below the pending

Here the layered-model rule gets a refinement. Normally
`displayed = base − pending`, but if that math goes negative, I **don't apply** the
decrement: I show the new base and flag the request as "at risk · base changed." I
never show a negative balance nor silently discard the request.

On the **employee** side (request in flight), this is option C: warn immediately,
but only kill the request when the HCM actually rejects. They can do a **withdraw**
(retract their own request) or let the HCM decide. Withdraw works like this: if the
request hasn't been sent to the HCM yet, I just clear the local delta; if it has, I
send a cancellation to the HCM — consistent with the HCM being the owner.

On the **manager** side (commit), the equivalent is the fresh re-read: when opening
the decision, I re-read the cell; if the new number doesn't cover the request, I
file nothing and offer Refresh & retry, Deny, or Ask to resubmit. It's 3.1 in
practice — pessimistic at the manager's commit.

### 5.5 Background refetch vs in-flight action

The pending layer is what protects the employee's action from a background refetch.
When a reconciliation brings a new base, it replaces only the base layer; the
pending delta is re-applied on top of the new value (rebase). This way a refetch
never invalidates an in-flight request the employee just made — the request
survives the update.

### 5.6 The three HCM failure modes

The requirements say the UI should degrade when the HCM is "slow, wrong, or
silent." I treated this as three distinct modes:

**Rejects** — clear error (409, insufficient balance or invalid dimension). I
revert the delta and show an explicit message.

**Lies** — responds 200, but the value is wrong. A read-back after the write
catches the mismatch; I treat it as unconfirmed and show the conflict. This is why
no success becomes "approved" without the read-back matching.

**Goes silent** — doesn't respond (timeout). On the **read** (10s timeout), I
degrade to the last known value, marked as unconfirmed, with backoff retry — never
a blank screen. On the **write** (60s timeout), the request stays "no ack · still
pending," and never becomes approved or failed without the HCM speaking. There is
no cancel button in that state on purpose: cancelling during the "no ack" would be
ambiguous, because the write may have arrived — no cancel, no divergence. And I
block new writes while the HCM is down (the "+ Request" button is disabled), so as
not to queue what can't be confirmed. If the backoff runs out (5 attempts), the
auto-retry stops and only the manual refresh remains.

---

## 6. Testing strategy

The requirements ask for a deliberate choice of which kind of test guards which
kind of regression, and that it be defended. The goal is a system that future
contributors can't silently break. The word "silently" is the deciding factor: concentrate
rigor where the breakage goes unnoticed.

### 6.1 The three layers and what each one guards well

I use the three test layers the requirements name, and each protects against a
different kind of regression:

- **Storybook interaction tests** guard state and UI regressions. Each of the 12
  states needs to render correctly, and the interaction-triggered transitions
  (clicking Submit, clicking Retry) need to happen. They're cheap, so I have many.
- **Component tests** guard the logic of an isolated component. For example:
  `displayed = base − pending` with the clamp that never goes negative; the right
  badge for each status; the "was 10" disappearing on confirm.
- **Integration tests against the mock HCM** guard the lifecycle transitions
  end-to-end. For example: optimistic → confirmed or reverted; the read-back
  catching the lie; the negative rebase.

### 6.2 Risk-based priority

Here's the deliberate part. I don't test everything with the same weight — I use a
criterion to decide what deserves the expensive integration test. A scenario only
earns integration if it passes all three filters: it's catastrophic if it breaks;
it's silent (goes unnoticed instead of being obvious); and it can only be caught with
integration, not with a cheap component or story test. That third filter is what
the requirements mean by "which kind of test guards which kind of regression" —
testing with integration something a component test already catches would be
wasteful.

Running the criterion, the plan comes out in three layers:

**Integration** (the expensive guard) — three transitions, and only three:
- `write → read-back → reconcile`: catches silently-wrong, when the HCM lies.
- `queue → balance changes → re-read at commit`: catches approval against a stale
  balance.
- `submit → 409 → revert to stored`: catches the ghost balance from the rollback.

I promoted the rollback to full integration because a ghost balance is as serious
as approving wrong, and the rejection trigger is inseparable from the behavior I
want to guarantee. It's no coincidence that the three are exactly the three
problems from the requirements: the HCM that lies, that changes, and that rejects.

**Component** (pure logic, cheap): `displayed = base − pending` with the clamp that
never goes negative — this is where the rebase from case 1.8 is guarded, without
needing the HCM; the badge mapping; the "was 10" disappearing on confirm; and the
optimistic reducer that stores the previous value, applies the delta, and reverts.

**Storybook** (the visual net): the 12 states rendering, plus the
interaction-triggered transitions.

And what I leave **out on purpose** — which is the most important part of the
defense: the negative rebase does not become an integration test, because the failure is
immediately visible on screen (a negative balance) and the logic is a pure function, so a
component test is enough. And loading, empty, and stale stay only as stories.
Showing where I chose not to spend integration is what proves the choice was
deliberate, not automatic.

### 6.3 Defense

I chose this split to avoid the two extremes. Testing everything with integration
would be slow and brittle: it couples the tests to the mock and makes CI slow,
which discourages running it. Integration is expensive, so it's reserved for the
three transitions where the breakage is catastrophic, silent, and only shows up on
the full path. At the other extreme, testing only with stories would prove the
state renders, but not that the reconciliation logic is correct — and reconciliation
is the heart of the app, since the problem the requirements gave is precisely the
HCM that lies, changes, and rejects. Testing only render would cover everything
except the hard part.

The idea that ties the three layers together: each one guards a different kind of
regression, with no wasted overlap — story covers UI, component covers isolated
logic, integration covers the lifecycle transitions. And the principle behind the
prioritization is to concentrate the expensive test where the failure would go
unnoticed. The happy path almost tests itself, because every demo exercises it; the
rare case is exactly what no one walks through by hand, so it's where the automated
test is the only line of defense.

### 6.4 Test cases

These are the cases I design; the agent implements them. Each mock trigger (3.4)
enables a case, and each case follows the given / when / then format. I kept it as
a list on purpose — for test cases, structured given/when/then is easier to consult
than running text.

**Integration** (the three transitions from 6.2):
- **IT-1 silently-wrong.** Given a base balance of 10; when a POST of 2 days gets a
  200 from the mock but the read-back returns a value that doesn't match; then the
  state goes to reconcile + warn, doesn't mark approved, and the balance doesn't go
  ghost.
- **IT-2 manager stale.** Given the queue with "bal @ submit = 8"; when the mock
  lowers the cell to 1 before the Approve; then, on opening the decision, the
  re-read shows 1 and the Approve is blocked (nothing is filed).
- **IT-3 reject rollback.** Given a base balance of 10 and an optimistic request of
  2 (showing 8); when the mock responds 409; then it reverts to 10, the request
  becomes failed/retry, and the banner is explicit.

**Component** (pure logic):
- **CT-1 clamp.** `f(base=1, pending=2)` doesn't apply the decrement; shows 1 + a
  conflict flag (never −1).
- **CT-2 display.** `f(base=10, pending=2)` → 8.
- **CT-3 badge.** Each status maps to the correct badge.
- **CT-4 confirm.** Read-back matches → "was 10" disappears and the cell becomes
  solid.
- **CT-5 optimistic reducer.** Applies the delta, stores the previous value, and
  reverts to the previous value on error.

**Storybook interaction** (the 12 states):
- One story per matrix state (correct render).
- Interaction-triggered transitions: clicking Submit → optimistic-pending;
  clicking Retry in the silent state → fires a refetch; etc.

Coverage proof: the runner report plus the 12 stories running in Storybook.

---

## 7. Storybook state matrix

Storybook is the proof that I thought beyond the happy path. I built a matrix with
the 12 states the `BalanceCard` can take on, each one as a story:

`loading`, `empty`, `synced` (default), `stale`, `optimistic-pending`,
`optimistic-rolled-back`, `hcm-rejected`, `hcm-silently-wrong`,
`refreshed-mid-session`, `hcm-silent/timeout`, `base-dropped/rebase`,
`retry-exhausted (5/5)`.

This covers the whole app: the 12 states, the three HCM failure modes, the two
happy tails (employee and manager seeing the request approved), the two collision
directions (balance going up and down underneath), and the terminal
retry-exhausted state.

**Visual vocabulary.** The states share a consistent visual language, which I
treated as a design decision: a solid border means confirmed by read-back;
dashed/hatched is a provisional delta (optimistic, pending); the yellow highlight
marks an upstream mutation (balance changed underneath); and the "as of HH:MM"
shows each cell's independent age.

**The three moments of conflict.** It's worth distinguishing the three, because
they're different situations that shouldn't be merged:
- `stale-caught-at-approval`: the manager re-reads the cell **before** filing, sees
  it doesn't fit, and nothing is filed. It's the best case — the problem is
  prevented.
- `hcm-rejected`: the request was filed and the HCM returned a clear error (409).
  Rollback.
- `hcm-silently-wrong`: the request was filed, the HCM said 200/success, but the
  read-back later reveals it lied. It's the recoverable late contradiction — the
  hardest case.

---

## 8. Specific decisions and out of scope

### 8.1 Over-request in the form

When the employee requests more days than the balance shows (the preview would go
negative, like "10 → −2"), I block the submit locally: the button won't let them
send a request that's already visibly out of bounds, instead of sending the HCM a
call that will predictably be rejected.

The trade-off: if the displayed balance is stale on the low side (the screen shows
10, but the HCM already granted a bonus and the real value is 15), the block
prevents a request that would actually fit. I accept that risk because it's rare
and client-side validation is standard — but it's the point where the choice can be
questioned.

### 8.2 Out of scope on purpose

Two cases I'm aware of and left out consciously:
- **Concurrent requests on the same cell** (several deltas stacked): the model
  already supports it, because what's displayed is base − the sum of the pending
  items, but I didn't draw a dedicated story. Low risk.
- **Batch reconciliation touching several cells at once** (the start of the year,
  versus the single-cell bonus from case 1.5): it's the same mechanism from 1.5
  applied to N cells, so I didn't draw a separate variant.
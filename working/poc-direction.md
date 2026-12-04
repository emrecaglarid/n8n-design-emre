# PoC direction: test copies that learn, an outbox, and shadow mode

Draft for discussion, 16 Nov 2026. Builds on `discovery.md`. Nothing here is decided.

## The goal behind the goal

The goal is not "a safe test chat". It is "a builder trusts an agent enough to let it act
on real people and real data". A test copy is the first rung of a ladder. One mechanism
(a copy of the apps, plus an outbox of what the agent would change) can carry every rung:

| Rung | Inputs | Reads | Writes | Who sees the writes |
|---|---|---|---|---|
| 1. Test | builder types | copy, learned from the real account | outbox, never sent | builder, in the test pane |
| 2. Shadow | real inputs (real email, real chat) | real, through the copy | outbox, never sent | builder, in a review queue |
| 3. Supervised | real inputs | real | outbox, sent after approval | builder approves each one |
| 4. Live | real inputs | real | sent | spot checks, the outbox becomes a log |

The PoC builds rung 1 for real, and shapes the data so that rung 2 is a small step.

## 1. The copy learns the context

Today, a test tenant starts from invented demo data. A builder would see "Harbor & Pine",
not their own sheet. Three levels, from cheapest to most real:

1. **Generic world.** This is what exists today. It is fine for a canned demo, but useless
   for a builder's own agent.
2. **Agent-scoped copy (proposed for the PoC).** The agent's tool configuration says
   exactly what it can touch: this sheet id, the #support channel, HubSpot contacts, a
   Shopify store. Before the first message, n8n reads that slice from the real account
   with the builder's own credentials. Reads are safe. n8n turns the slice into a gym world
   overlay (`table`, `channel` + `chat_message`, `crm_contact`, `order`) and seeds the test
   tenant with it.
   - The slice is small, fast to read and easy to explain in the UI: "Using a copy of
     Support log, #support and 3 HubSpot contacts".
3. **Lazy hydration.** Some ids are only known at run time (order #4821, dana.lee@).
   The first time a test read asks for a record that the copy doesn't have, n8n fetches
   it from the real app, seeds it into the tenant, and then lets the read hit the tenant.
   - After that, the copy answers every read, so a read always includes this test's
     writes.
   - This gives the plan's original promise ("real data, with this test's changes on top")
     without a read-through proxy in the gym.

**Source is swappable.** The learner reads through vendor APIs. Its source can be the
base Harbor & Pine tenant (no real accounts needed, the same code) or real sandbox
accounts. Build against the base tenant first, then point it at real accounts for the demo.

**Where the learner lives.** For the PoC it lives in n8n, with one converter for each of the
five demo vendors. Long term it belongs in the gym: each vendor already knows its own
data shapes, so a `Hydrate` per vendor next to `Seed` is the natural home.

**Tension to raise with the gym team.** The gym's seeding design says "Synthetic: every
seeded value is invented" (`ai-gym/docs/services/00_seeding.md`, goal 5). That rule
exists for RL training data. A builder's own test copy is a different use: it is their
own data, local and thrown away. But it needs an explicit call. The alternative is a
synthetic look-alike: learn the shape (columns, properties, channel names, volumes) and
invent the values with an LLM. It is safer to share, but "Dana" would not be in it.

## 2. The outbox: how writes are collected

Capture each write at three layers, and join them by `toolCallId`:

| Layer | What it tells us | Where |
|---|---|---|
| Intent | tool, parameters, the turn that called it | `@n8n/agents` tool call (already in SSE) |
| Wire | method, host, path, body, the exact request the node sent | the request hook in core (`evalLlmMockHandler` path) |
| Effect | the record changed, with before and after values, in the app's terms | gym event log (`state_change`) + a tenant snapshot diff per turn |

- The **preview** is built from the effect: the email as Dana would see it, the row in the
  sheet.
- The **wire** layer is the fallback for anything the effect layer can't render, and it
  is the basis for "send for real" later. Sending for real is a replay of the captured
  request with the real credential, after translating gym ids to real ids with the gym's
  ref map.
- The **intent** layer explains why the agent did it.

**Why not just intercept writes without the gym?** An HTTP hook could fake every write
response by itself. But the agent would then read stale data: "what did you post in
#support?" would miss the post. The copy is what makes read-your-writes work.

## 3. Routing: per request, not per process

On today's :5680, `resolve.cjs` sends every vendor host to the gym for the whole process.
For the PoC we want normal runs to reach real apps and test chats to reach the copy, in
the same n8n.

- **The proposal:** in the request hook, which runs only for test-chat tool calls, give
  the request its own HTTPS agent whose lookup points at the gym. TLS still checks the real
  hostname.
- **Why its own agent:** pooled keep-alive sockets can't be shared between real and test
  traffic.
- **Fail closed, two layers:**
  - The credential is swapped to a gym token. A gym token sent to the real Gmail by
    mistake is rejected by Google.
  - The hook refuses any test-chat request to a host that the gym doesn't serve.

## 4. Shadow mode

Shadow mode means the agent runs on real inputs, and its writes go to the outbox
instead of the apps. Three variants, all on the same outbox:

- **Shadow before live.** A new agent's first N real conversations run in shadow. The
  builder reviews "Would have sent" items, then turns writes on.
- **Version shadow** (the Scientist pattern from GitHub). The published version acts for
  real, and the draft runs next to it on the same input. The two outboxes are compared:
  "Draft would also have posted in #support, and would not have updated HubSpot".
  This is the strongest pre-publish check there is.
- **Supervised.** This is shadow, plus "Send" on each outbox item.

For the PoC, build the outbox with a `source: test | shadow` field and a version id.
Demo shadow only if rung 1 is solid. It needs a real trigger, for example the agent's
chat channel or one real Gmail inbox.

## Methods borrowed from other fields

- **Copy-on-write branches** (databases, git): fork, diff, discard. "Start clean" is
  discard, and "send for real" is a merge.
- **Stripe test mode:** test keys that can never touch live money, test objects shown in
  the same dashboard, and test clocks. The gym's tenant clock could run time-based
  triggers later.
- **Dark launches and Scientist:** run the new code on real traffic, compare, and act only
  on the old path. This is version shadow.
- **VCR (record and replay):** the wire layer, recorded per test, gives replays and
  regression tests for free.

## An outside judge for the PoC

Write the acceptance checklist as a script that runs against the stack, not as ticks in
a list:
- run the demo through the chat API
- assert 4 outbox items, and 0 new events on the source (base tenant or real accounts)
- run two chats in parallel and assert they are isolated
- run "Start clean" and assert the agent no longer sees the post
- stop the gym and assert the write is refused

Drive the browser for the UI half.

## UX topics to discuss

1. Should the copy be visible or invisible? Should the test pane say what was copied
   and when ("Using a copy of #support, Support log, copied 2 min ago")?
2. Reads and writes in the chat: how different should they look, and is a read of the
   copy labelled?
3. The changes list (outbox): a panel, a tab, or inline only? How does it scale to 40
   changes in a long test?
4. Wording for shadow: "Would have sent", and how it differs from "Not sent" in a test.
5. Freshness: when the real data changes during a test, should we refresh the copy, warn,
   or ignore it?
6. Unsupported tools: block them, or let them run for real with a clear label? Is that
   the builder's choice, per tool?
7. The ladder in the UI: is it one control ("How much can it do on its own") or separate
   modes? How does it connect to the earlier Checks and autopilot work?
8. Start clean versus "start from this point" (fork a test after turn 3).

## Decisions (16 Nov, with Emre)

1. **Reads use real data by default.** The copy is filled from the real accounts. Invented
   records are added only on purpose, for "what if" cases that real data doesn't have.
2. **Real test accounts for Gmail, Sheets, Slack and HubSpot** (Shopify is still open). The
   setup steps are in `test-accounts.md`.
3. **A real copy for the builder's own tests**, and an invented look-alike for anything
   shared. This needs agreement from the gym team.
4. **Shadow mode is not built.** Each change carries `source: test` so it can be added later.

## UX direction (16 Nov, with Emre)

- Stay as close to the real test pane as possible. Add or change only what the copy needs.
- Emre's artifact (CZwwZWmEJk9dsusMmZMkC1) is the reference. From it, keep the changes counter and its list, the app-like previews with a dashed outline, and the read-back of held writes. Drop Live, the mode band, Checks, the dismissible note and the second "new" action.
- Don't name the sender by role ("customer" or "teammate"). This is still being discussed.

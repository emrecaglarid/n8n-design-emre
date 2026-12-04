# AI Trust prototype — review of revision 3, and the next build slice

## Context

Emre asked for a critical read of the Cowork brief "AI Trust — prototype brief (revision 3)"
before we build against it. The brief is a real improvement on revision 2: dropping the publish
checkpoint is well evidenced, and reframing the group chat as a *findings stream from sources*
answers Tuukka's objection cleanly while mapping onto code that already exists.

Three items in it, however, cannot be built as written — one adopts a riskier mechanism than
necessary, one has an impossible dependency order, and one reverses a UX decision we already
made deliberately in the prototype. This plan records those findings and sequences the next
prototype slice around the parts that survive.

Repo: `~/Documents/claude-code/n8n`, branch `idea/ai-trust-q3-design-directions`
(origin `emrecaglarid/n8n-design-emre` — never push upstream).

---

## Review findings that change the build

### 1. Localization should be deterministic first, ranked second (§3.5)

The brief says "rank, do not assert", which implies a classifier and inherits its own kill
condition ("accuracy lands too low to rank honestly"). For the most common case that risk is
avoidable: search the run data for the span the user selected.

- Span appears verbatim in an upstream node's output → it was **passed through**. Name that
  node. No model, no accuracy threshold, no guess.
- Span appears nowhere upstream → it was **generated**. Instructions are the lever.
- Only the residue (paraphrased or reformatted values) needs ranked candidates.

This is the F1–F4 sequence already drawn in Paper (page `4-0`, container "Follow-up: Where did
the bad output come from?"). Recommendation: make provenance primary, ranking the fallback.

### 2. Change-diff's data dependency is inverted (§2.2 vs §3.4)

"Re-run the last known-good input" requires a retained input, which is Tier 3 *captured
fixtures* — the tier §3.4 defers last, behind a redaction story. So the item with the strongest
telemetry (77.5% edited after go-live) is gated on the most-deferred data tier.

The prototype already proves a cheaper path that stores **no inputs at all**: it diffs the new
output against the last approved output for the same node.
See `lastApprovedFor()` / `changedSinceApproved()` in
`packages/frontend/editor-ui/src/experiments/simulatedOutputPreview/simulatedOutputPreview.store.ts`
and the persisted `OutputRecord` (output text + verdict + reason/correction, no input).

Recommendation: output-to-output diff for v1; input replay only after redaction exists.

### 3. Model A's default contradicts the research it cites (§3.1)

The research says users **correct rather than explain**. But regeneration is not correction —
it produces a new candidate the user must judge again, which is another *verdict*, not a
correction. The escape hatch ("write the replacement directly") is the gesture the evidence
actually supports, and it is listed as the fallback.

Cost matters too: 👎 is currently instant. Model A puts a model round-trip in front of the
cheapest gesture in the system.

**Decided — Model A′:** 👎 immediately shows the output **editable in place** (zero latency,
zero tokens, a real correction). Chips become optional accelerators that regenerate on demand.
`OutputVerdictModal.vue` already prefills a "Correct output (Optional)" field with the original,
so this is a default change, not a new build.

### 4. The honesty-marker rule collides with a decision already made (§3.3)

§3.3 requires an explicit marker on every notch and forbids photo-realistic replicas. The
prototype does the opposite on both counts, on purpose:

- `SlackWindow.vue` renders Slack chrome (traffic lights, `#channel`, avatars, APP badges);
  there is an email equivalent.
- The marker was deliberately switched off on the agent stage —
  `simulated-label=""` at `experiments/agentPreviewStage/AgentPreviewStage.vue:333` — because it
  read as noise. The dial's own label ("Preview only") carries the meaning instead.

Also: `DestinationNotch` declares three notches, but `PreviewDestination` models only two
(`preview` | `test`) with Live as a locked menu item, so the go-live moment the brief hangs the
stakes question on does not exist yet.

**Decided:** keep the realistic chrome, and carry the honesty on the dial label for simulated
and test. An in-frame marker returns **only at the Live notch**, where confusion actually costs
something. Nothing changes in this slice — the marker lands with the Live notch (deferred
below), and §3.3's "no photo-realistic replica" rule is knowingly declined.

### 5. Silent mid-chain failure has no capture mechanism (§4 vs §3)

§4 puts silent breakage in scope, but every mechanism listed fires when a human looks at an
output, and the retro batch samples outputs that exist. The case where a middle step returns
empty and the final output still reads plausibly is caught by nothing. Revision 2 had this;
revision 3 dropped it.

The findings model fixes it for free if `source` may be n8n itself: raise a finding when a
mid-chain output changes shape while the final output looks stable.

### 6. Smaller notes

- **Findings scope is under-specified for agents.** The enum is "whole output, span, or node",
  but §3.1 concedes the agent unit is the turn or tool call. Today's `TesterFinding`
  (`id/input/reply/whatToCheck/status`) has no source or scope at all, and source is implied by
  a separate `CrewMemberKind`. Implementing §2.3 is a real refactor, not a rename.
- **"Blocking off by default" cannot be how the stakes dial expresses itself** (§3.2). With
  5.94% having any oversight, nobody enables it. Either drop the claim or make exactly one
  finding type block at the Live notch.
- **The retro batch's modal experience is the empty digest** (§3.6). With 86.25% dormant by
  week 4, most workflows get "nothing ran this week" every week — the newsletter death its own
  kill row predicts. Fire the dormancy message once per dormancy, not weekly.
- **Model D is the only silent collector** in an otherwise data-careful brief. It is metadata,
  not content — say so explicitly.
- **Four capture models, no decision rule.** Model B cannot be validated on the current
  evidence base (zero judge sessions, by the brief's own admission); Model C is the cheapest
  strong signal and users already improvise it. Without a stated order this resolves by build
  cost, so A and D win by default rather than by evidence.

---

## Step 0 — variant switching (build first, everything else hangs off it)

Three alternatives need to coexist in the prototype and be switchable live, so a stakeholder can
feel the difference instead of reading about it:

| Axis | Notches |
|---|---|
| `localization` | `provenance` · `ranked` · `off` |
| `annotation` (Model B) | `on` · `off` |
| `secondCandidate` (Model C) | `on` · `off` |

Capture model is **not** an axis — only Model A′ gets built, per the decision in finding 3.

The repo's own experiment pattern is
PostHog-driven (`posthogStore.getVariant(...)`, see `experiments/utils.ts` and
`experiments/sidebarExpanded/useSidebarExpandedExperiment.ts`) — unusable here, since it needs a
real flag service and cannot be flipped without a deploy. So: a local variants store, written to
from three places.

New `experiments/variants/`:

- **`variants.ts`** — typed axis definitions plus named presets. Pure data, no imports.
- **`variants.store.ts`** — Pinia store, the single source of truth. On init, URL params win
  over `localStorage`, then it writes through; so a pasted link always renders deterministically.
- **`VariantMenu.vue`** — a mock **Variant** menu button in the top toolbar, styled as product
  chrome so switching can happen openly in front of people. One section per axis with the
  current selection ticked, plus named presets at the top. Follows the existing dropdown
  pattern in `experiments/destinationPreviews/DestinationDropdown.vue`.

Mount points — both headers already have a `.right` region:

- Agent builder: `features/agents/components/AgentBuilderHeader.vue`, in `.right` before the
  preview toggle (line ~204).
- Workflow: `app/components/MainHeader/WorkflowDetails.vue`, alongside Saved / Share / Publish.

Rules that keep this from rotting:

- **Every read goes through the store** — `const v = useVariantsStore()`, then `v.localization`.
  No feature checks scattered as booleans.
- **Alternatives are sibling components with one shared props contract**, switched at a single
  call site with `<component :is>`. Not stacked `v-if`s inside one file, or the variants
  contaminate each other and the file becomes unreadable.
- **Presets carry the argument.** "Rev 3 as written" vs "Our recommendation" vs "Verdict only"
  means a demo is one menu item, not three axes set by hand.

DialKit is not the switch. It stays available behind `?dials=1` for numeric tuning only — the
findings row cap, how many ranked candidates to show — where finding the right number in front
of someone beats guessing. If that never gets used, the dependency can come back out.

Sharing a specific variant is then just a URL:
`localhost:8080/workflow/v6qyMVmvxAvsw6xB?localize=provenance&annotation=on`

Scaffolding cost is small (~100 lines); the expense is building each alternative, and this makes
that expense visible rather than branching the whole prototype.

## Decided since — agent builder drops the group-chat metaphor (Paper rev3, Sept 2026)

Emre backtracked from the multi-persona chat after wireframing it: separate bots in the
thread make it unclear who to address (Tuukka's original objection, resurfacing). The settled
direction, now drawn consistently across F-G.1/2/3/5 in the Paper deck ("Flow wireframes —
rev3 amended"):

- **One chat, one voice.** The Builder is the only conversational identity in the agent
  builder's chat panel. The Tester never speaks — its runs surface as a muted, collapsible
  **tool-call disclosure row** nested under the Builder's turn ("🔧 Used Tester — '…'"),
  matching n8n's real tool-call/activity-tree pattern.
- **Reviewers are a registry, not participants.** The set (Tester agent, rules, template
  judges, human reviewers) lives as an **overlapping avatar stack pinned top-right of the
  preview surface** — where the removed "Only you ▾" pill used to sit — clicking it opens a
  floating panel (rows: avatar + name + type subtitle + optional "+ Add", footer "Manage").
  Dashed-ring avatars mark uncertain sources (rules, unadded template judges); solid marks
  humans/built-ins. The same box appears in the Sessions tab and the workflow-level Outputs
  tab (F-K.2), so it's one component in code.
- **"Only you" dropdown removed** from the preview toolbar; "Preview only ▾" (the stakes
  dial) stays.

Implications for the build slice below: `AgentCrewPanel.vue`'s `greeting`/`finding` feed items
(Tester avatar + speech) and the "joined" system lines are the wrong shape — Tester activity
should render as a tool-call disclosure under the Builder, and the reviewers registry becomes
its own component mounted on the preview stage, not chat content. Step 1's findings object is
unaffected (it's what feeds the registry's rows and the disclosure content).

## Built — rev3 amended sync (Sept 2026)

The Paper page "Flow wireframes — rev3 amended" is now what the prototype shows. Shape of the code,
so the next person can find things:

- **`experiments/findings/`** — the reject flow is a **docked panel**, not a modal. `VerdictPanel.vue`
  implements the contract in `verdictPanel.types.ts` and imports no workflow or agent store; hosts
  adapt. `WorkflowVerdictDock.vue` mounts it in `NodeView.vue` beside the live canvas
  (`store.outputsView === 'dock'`); `AgentPreviewStage.vue` mounts it over the purple stage with
  `theme="dark"`. Trace cards are siblings switched on `variants.localization`
  (`TraceCardProvenance` / `TraceCardRanked`); `useWorkflowVerdictProvenance.ts` is the workflow
  adapter that also highlights nodes (`setupPanel.store`) and paints `CanvasNodeTraceBadge` pills.
  `rewrites.ts` holds the chips; `textDiff.ts` marks changed spans in the compare panes.
- **`experiments/reviewers/`** — the registry (store + `ReviewersList` / `ReviewerAvatarStack` /
  `ReviewersPopover` / `ManageReviewersModal` / `RuleDraftPanel`), one component reused on the stage,
  in the agent Sessions tab and in the workflow Outputs tab. Scope keys `workflow:<id>` / `agent:<id>`.
- **Outputs tab** (`WorkflowOutputsView.vue`) — K.2 layout only: runs list + Reviewers box + draft
  rules; `store.listRoute` drives runs → run detail (Findings list) → docked rule panel. Mock rows come
  from `mock/outputsTabMock.ts` and never touch `records`.
- **Destinations** (`destinationPreviews/`) — `destinations.store.ts`, flat dropdown with test
  destinations, the feedback toggle, a clickable Live notch that opens `LiveSwitchDialog.vue`, and the
  LIVE badge as the only in-frame honesty marker (finding 4 above). `AudienceDropdown` is gone.
- **Agent builder** — one voice: `AgentCrewPanel` renders the Builder's offer, `TesterToolCallRow`
  ("Used Tester — …", an `N8nAiActivityStep`) and the auto-applied instruction card. `AgentCrewAvatarRow`
  is deleted; the registry lives top-right of the stage. The stage dims the pre-fix reply and draws
  the "same request, replayed after the fix" divider; 👍 reads "Keep it" during a replay.
  `agentSessions/AgentSessionsOverview.vue` replaces the Sessions tab body (stock list untouched).
- **Store modes** — `simulatedOutputPreview.store.ts` has `outputsView: 'closed' | 'list' | 'dock'`;
  `MainHeader.vue` keeps the segmented control on "Outputs" for both bodies.

Known gaps: the replay divider does not survive a reload (message ids regenerate); the tool-call row
sits under the last Builder turn rather than interleaved with Instance AI messages; "Change tone ↻"
is a deterministic rewrite labelled as a suggestion.

## Build slice — Steps 0–5 (done before the rev3 sync)

All paths under `packages/frontend/editor-ui/src/`.

### Step 1 — Findings object (foundation)

`experiments/agentCrew/agentCrew.store.ts`

Give findings the brief's shape: `source` (built-in tester | user agent | human | n8n),
`scope` (`whole` | `span` | `node` | `turn`), `status` (`open` | `accepted` | `dismissed`),
`body` (`reason`, optional `replacement`). Keep `CrewFeedItem` as a *renderer* over findings so
`AgentCrewPanel.vue` keeps working; humans and agents produce the same object. Reuse the
existing `CrewMemberKind` values as the source enum. Note the rendering direction has since
changed (see "Decided since" above): the feed's Tester-as-speaker items get replaced by
tool-call disclosures, but the findings object itself is unchanged by that.

### Step 2 — Scope line + verdict in the reject dialog

`experiments/simulatedOutputPreview/components/OutputVerdictModal.vue`

This step *is* the `annotation` axis, so both notches come out of one build:

- **`annotation: on`** — scope line above the composer reading "About the whole output", or the
  selected element with an ×, and that line is the only scoping mechanism. Span-scoped findings.
- **`annotation: off`** — verdict only, no scope line, no span selection. Tests whether judges
  want notes at all or just a verdict.

Shared by both notches:

- Segmented control: **Not right** / **Mostly fine, one issue**, defaulted from the button
  pressed, so nitpicks stop marking whole outputs rejected.
- One Save commits one verdict with N findings (Step 1's object).
- Keep the existing `REASON_CHIPS` as the fast path.

### Step 3 — Model A′ default

Same file. 👎 shows the output editable immediately; chips regenerate on demand rather than on
open. Capture the accepted final state plus which chips were tapped — not intermediate
regenerations.

The regenerate-on-open variant from the brief is not built. If it needs comparing later, wire
the two defaults to a `useDialKit` toggle — `dialkit` and `motion-v` are already installed in
editor-ui.

### Step 4 — Deterministic localization

New `experiments/outputProvenance/` + a step in the reject dialog.

Walk the run's node outputs (available via the workflow store's run data, the same source
`buildTriggerSummary()` already reads in
`experiments/simulatedOutputPreview/composables/useSimulatedOutputPreviews.ts`) and look for the
selected span.

- **`localization: provenance`** — verbatim hit → name the node, offer no instruction change.
  No hit → generated, route to the instruction proposal that `agentCrew.store.ts`
  `applyProposal()` already performs for real. Unattributable → fall through to ranked,
  labelled as guesses.
- **`localization: ranked`** — always show two or three candidate steps, most likely first, and
  let the user confirm. The brief's version, so the two can be compared directly.
- **`localization: off`** — 👎 ends in a verdict, as it does today. The control condition.

Needs the span from Step 2, so it only reaches full strength with `annotation: on`; with
annotation off, provenance runs against the whole output text and will attribute less often.
Worth seeing that degradation rather than hiding it.

### Step 5 — Model C, pick one of two

`secondCandidate: on` renders two outputs side by side with "which is better?" and no
articulation at all.

Honest cost note: a real second candidate means running the generating node twice per execution,
so this notch roughly doubles model spend on every run it touches and adds latency before the
card appears. That is the actual reason to keep it behind a switch rather than shipping it on.
Build it last — if the second generation proves too slow to demo, the finding is itself useful.

### Deferred to the next slice

- **Findings summary strip** — collapsed-by-default strip on the output card and the workflow,
  rows of source + one-line result + status, fed from Step 1 and `changedSinceApproved()` so
  findings re-evaluate on change. Ship very few rows.
- **Live notch** — `experiments/destinationPreviews/surfaceDial.ts` +
  `DestinationDropdown.vue`. Make Live a real third notch so the go-live moment exists, and add
  the in-frame honesty marker that finding 4 assigns to Live only.

### Not planned

Model B multiplayer annotation (gated on any judge session), Model C two-candidate spike,
retro batch (needs backend + email, out of prototype reach), Tier 2/3 mock data.

---

## Verification

Dev environment (background Bash, `dangerouslyDisableSandbox: true`):

```
cd ~/Documents/claude-code/n8n && set -a && source .env && set +a && \
N8N_ENABLED_MODULES="agents,instance-ai,agent-evals" N8N_AGENT_EVALS_ENABLED=true pnpm dev:fe
```

Sandbox service must be up for the builder: `pnpm --filter n8n-containers services --services
sandbox --name n8n-svc-sandbox` (writes the URL into `packages/cli/bin/.env`; restart the
backend after it changes).

End-to-end checks, in the browser (FE :8080):

1. **Variant menu** — the button appears in both the workflow and agent-builder toolbars,
   switching a notch takes effect without a reload, and a `?localize=…&annotation=…` link opens
   in that exact configuration.
2. **Workflow, whole-output reject** — run "My workflow 3", 👎 a Slack card, confirm the output
   is immediately editable (Model A′, no wait), pick a chip, Save; the row appears in Outputs.
3. **Span-scoped finding** (`annotation: on`) — select "15 September", confirm the scope line
   becomes the quoted span with an ×, and the note is recorded against the span, not the output.
   Then flip to `annotation: off` and confirm the scope line and selection are gone.
4. **Mostly-fine verdict** — same reject with "Mostly fine, one issue"; confirm the output does
   not count as rejected in the Outputs tab.
5. **Provenance, node case** — patch `Edit Fields`' `due_date` via the API, re-run, reject the
   date span; expect `Edit Fields` named and **no** instruction change offered. Flip to
   `localization: ranked` and confirm the same rejection now shows ranked guesses instead.
6. **Provenance, model case** — reject a generated phrase in the agent preview; expect the
   instruction proposal, then Apply & replay, and verify the line actually persisted with
   `GET /rest/projects/{p}/agents/v2/{a}/config`.
7. **Model C** (`secondCandidate: on`) — confirm two candidates render, the choice is recorded as
   a verdict, and note the added latency.
8. **Change-diff still works** — approve an output, change the data, re-run; expect "1 looks
   right · 1 changed since you approved it" (regression check: Step 1 touches the store this
   relies on).

Then `pnpm typecheck` in `packages/frontend/editor-ui`, lint the touched files, and commit to
`idea/ai-trust-q3-design-directions`.

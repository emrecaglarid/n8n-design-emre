# Phase 0 discovery: test chats in their own temporary copy of the apps

Date: 16 Nov 2026. Read only, no code changed. Repos:
- n8n: this worktree (`emrecaglarid/agent-gym-explore`, off master 464d13b9c4)
- ai-gym: `~/Documents/claude-code/ai-gym` (c2205fe8)
- seeds: `~/Documents/claude-code/agent-gym-lab/seed`

Gym paths are relative to `ai-gym/services/gym/`. n8n paths are relative to `packages/`.

## The one thing that changes the plan

The gym does not sit in front of the real apps. Every vendor is a **fake**: a Go
implementation of the vendor API that serves data only from its own tenant store.
Nothing reads through to the real Gmail, Slack or HubSpot (the only upstream caller
is `vendors/sim-composio`). So "real reads + this test's writes layered on top"
is not possible with the gym as it is.

What the gym gives us instead:

- **A "real account" = a base tenant.** It is seeded with a realistic world (Harbor & Pine today).
- **One test = a new tenant** created from the same world. Reads return the seeded
  data plus this test's writes. Writes stay in the tenant.

For the prototype this is enough, and arguably better for demos: the data is stable.
For the product, "starts from your real data" needs a new piece (a read-through
proxy or a copy-on-read import). It is out of scope for the prototype, but it is the
biggest open question. See open question 2.

A second consequence: on the local n8n (:5680), `resolve.cjs` points **every** gym
host at the gym for the **whole process**. Test chats and "real" runs on that instance
both hit fakes. In the demo, the "real apps" are the base tenant. The acceptance check
"no real email was sent" becomes "the base tenant has no new events".

## AI gym

**1. Create and destroy.** A tenant is created with `PUT /_sim/v1/tenants/{id}` and the
harness token. The body takes `world` or `world_ref`, `services[]`, `admin_token`
(16 or more characters) and `labels` (`mgmt/rest/tenants.go:18`). It is deleted with
`DELETE /_sim/v1/tenants/{id}`, which also revokes its tokens. The id is ours to choose
(`^[a-z0-9][a-z0-9_-]{0,62}$`), so we can use the n8n thread id. There is **no TTL and
no reaper**: the `ttl_s` field in `seed/tenant.mjs` is dropped silently. We must reap
tenants ourselves. Tenants are in memory in `-mode=test`, so creation is a registry entry
plus lazy seeding per vendor: expect milliseconds.

**2. Coverage.** About 50 vendors (see `gym/hosts.txt`). The demo set:

| App | Write | Read |
|---|---|---|
| Shopify | update/close/cancel order | `orders/{id}.json`, list |
| Gmail | `messages/send` | list, get messages (sent copy is labelled SENT) |
| Slack | `chat.postMessage` | `conversations.history` |
| Google Sheets | `values:append` | `values/{range}`, batchGet |
| HubSpot | v3 `PATCH crm/objects/contacts/{id}`, legacy createOrUpdate | v3 get, legacy profile |

The seed repo already has n8n tool nodes for all five (`seed/tools.mjs`), checked by
`validate.mjs`.

**3. How it sits between n8n and the app.** It uses a DNS and TLS override, not a proxy
or a node hook. The vendor is chosen by Host/SNI (`edge/router/router.go:196`). The
**tenant is chosen by the credential in the request** (`edge/router/faults.go:55`,
`Registry.ByToken`). So one n8n process can serve many tenants at the same time, but
**each test needs its own n8n credentials**, minted for its tenant by
`POST /_sim/v1/tenants/{t}/credentials {account, service}`, which returns n8n-shaped
`{type, data}`.

**4. State.** Each tenant has its own store, and writes run in a transaction on it. A
read after a write in the same tenant returns the write. This is traced for Gmail
(`kit/gmail/messages_write.go:70`, then `messages.go:86`) and Slack (`vendors/slack/methods.go:123`,
then `conversations.go:61`). Sheets, HubSpot and Shopify use the same store pattern but
were not traced line by line. To do: confirm by running one call of each.

**5. Change events.** Partly covered. Each tenant has an append-only event log
(`core/events`). There is one `api` event for each write: type (`email.sent`,
`message.created`, `record.updated`), op, path and created ids. Then there is one
`state_change.{created|updated|deleted}` event for each record, with `{kind, id}` and
`caused_by`. Read it with `GET /_sim/v1/tenants/{t}/monitor` or the `query_events` op.
**Missing:** the request payload and the before and after values. The cheapest way to
fill the gap:
- After each turn, read the changed ids from `/state`. This gives the "after" values.
- For "before", take a tenant snapshot (`GET /_gym/v1/tenants/{t}/snapshot`) before
  each turn and diff it after. Snapshots are in memory and small, and the gym budgets a
  10 MB import at about 200 ms.
- Snapshot per turn also gives "which turn caused it" for free.

**6. Unsupported service or operation.**
- An unknown route on a known host returns the vendor's own 404 and is logged as `Unrouted`.
- A host that the gym does not serve returns 421.
- A host that is not in `GYM_HOSTS` **goes to the real internet**, because
  `run-be.sh` does not set `GYM_DNS`. This is deliberate for the LLM providers, but it
  means that an HTTP Request tool to any other host is a real call. So "unsupported
  tools are blocked" must be enforced in n8n, not left to the gym.

**7. Pin or replay.** Snapshot export and import exist, and an import can target a new
tenant id. **Catch:** an import is rejected if its tokens already belong to a live
tenant (`core/tenant/tenant.go:254`). So we can't fork the base tenant by snapshot while
the base tenant lives. Create each test tenant from the world (`world_ref`) instead,
and mint fresh credentials. (Check that the world doc doesn't pin tokens. The Zendesk
`api_token` in `world.mjs` is fixed, which may collide.) A small gym addition,
"fork tenant with new tokens", would make snapshot-based starts possible later.

## n8n agents builder

**1. Send path.** `AgentChatPanel.vue:1369` calls `sendMessage`
(`composables/useAgentChatStream.ts:1877`). This sends a POST to
`/rest/projects/:projectId/agents/v2/:agentId/chat` with
`{message, sessionId, messageId, newSession?}`. It is streamed as SSE
(`AgentSseEvent`, `@n8n/api-types/src/agent-sse.ts:83`). The backend path is:
`agent-chat.controller.ts:252`, then the queue, then `consumePreview`
(`agent-message-queue-consumer.service.ts:261`), then
`AgentTestRunService.executePreparedDraftRun` (`agent-test-run.service.ts:212`), then
`executeForChat` (`agent-execution-orchestrator.service.ts:828`), then the runtime
cache, then the `@n8n/agents` loop.

**2. Tool execution and the hook.**
- **Node tools** run the real node inline (`tools/node-tool-factory.ts:154`, then
  `EphemeralNodeExecutor.executeInline`, `cli/src/node-execution/ephemeral-node-executor.ts:453`).
- **The hook already exists:** `AgentRuntimeInstrumentation.configureToolAdditionalData`
  (`agents/evaluation/agent-evaluation.contracts.ts:74`). It is called once for each
  node-tool call and once for each workflow-tool sub-execution. The Instance AI eval
  harness uses it to replace `credentialsHelper` and to set `evalLlmMockHandler`
  (`instance-ai/eval/agent-execution.service.ts:373`). That handler is checked in core
  before every outgoing request (`core/.../request-helpers/factory.ts:71`, `authentication.ts:83`).
  - **Swap credentials.** Our instrumentation replaces `credentialsHelper` so that a
    builder's Gmail credential resolves to this test's tenant credential of the same
    type. The node code and its HTTP request are unchanged, and the gym picks the
    tenant from the token.
  - **Fail closed and block.** The request-level hook sees each outgoing request
    (host, method). It can refuse a request whose host is not a gym host before it
    leaves the process.
- **Catches:**
  - Test-chat runtimes are cached per agent, draft and user, not per thread, and are
    built with `instrumentation = undefined` (`agent-runtime-cache.service.ts:344`).
    We need a world-aware cache key (or a bypass) and instrumentation that is passed in
    for test chats.
  - `configureToolAdditionalData` does not get the thread id. The node-tool handler has
    it (`toolCtx.persistence?.threadId`), so the thread id must be threaded through.
  - Workflow-tool instrumentation does not survive queue mode. This is fine locally.
- **Other tool kinds:** MCP, custom code, integrations and web search do not pass through
  this hook. For the prototype, flag them as "can't run in a test yet".

**3. Session id.** `sessionId` is the same as `threadId`. The client generates it in
`onNewChat` (`composables/useAgentBuilderSession.ts:109`), and it is stored in
`agent_execution_threads` (`entities/agent-execution-thread.entity.ts:22`). The world id
can be the thread id itself (a tenant id is ours to choose). This removes the need for a
new column; for the prototype, an in-memory map from thread to tenant and credentials
in a small service is enough. Test runs can be told apart from production runs:
`previewChat: true`, `usePublishedVersion: false` and `source: 'chat'`.

**4. Tool step rendering.** `AgentChatMessageList.vue` renders
`components/AgentChatToolSteps.vue` (`N8nAiActivityStep`, expandable body at about
`:299-344`). A write preview fits in that body. The `ToolCall` shape
(`features/ai/shared/agentsChat/types.ts:27`) has no node type or operation, so the
change data comes from our new endpoint (keyed by `toolCallId`), or from a new SSE
event that we add. A new event is better: the preview then appears live.

**5. Flag.** Use `N8N_ENV_FEAT_AGENT_TEST_WORLDS`. Any `N8N_ENV_FEAT_*` variable reaches the
frontend automatically (`frontend.service.ts:157`, `useEnvFeatureFlag().check(...)`).
The backend reads `process.env`. No config class is needed.

**6. Read or write.** There is no classification for node tools. Only MCP tools have one
(`classifyMcpTool`). For the prototype, the gym's event log is the source of truth after
the call (did it produce a `state_change`?). Before the call, the HTTP method is a good
signal.

## Proposed integration approach (for OK)

1. **Gym side, no Go changes.** A base tenant (Harbor & Pine) acts as "the real apps".
   Each test tenant is created from the same world doc on the first message, with
   id = `t-<threadId>`, and gets its own credentials.
2. **n8n backend, a new `agent-test-worlds` folder in `cli/src/modules/agents/`, behind the flag:**
   - **`TestWorldService`:** creates, looks up and deletes tenants. It maps the thread to the
     tenant and its credentials by credential type, and runs a 24-hour reaper.
   - **Instrumentation for test chats:** swaps `credentialsHelper` to the tenant's
     credentials, and refuses any request to a non-gym host. If the gym is down, tenant
     creation fails and the turn errors before any tool runs (fail closed).
   - **Changes:** take a snapshot before each turn and read the event log and state after
     it. This gives a list of `{app, op, target, payload, before, after, turnId, toolCallId}`.
     It is exposed as `GET .../agents/v2/:agentId/chat/:threadId/changes` and as a new SSE
     event `test-change`.
   - **Start clean and new chat:** these delete the tenant.
3. **Small edits to existing code:** pass the instrumentation in the test-chat path, add
   the thread id to the tool context, and make the cache key world-aware.
4. **Frontend:** a new `features/agents/testChanges/` folder with the header count, the
   changes panel, the write previews in `AgentChatToolSteps`, Start clean, and the
   "can't run in a test" line.

## Mismatches with the plan, and proposals

- **"Reads go to the real apps."** This is not possible with the gym. The proposal: a
  seeded base tenant stands in for the real account. Keep "start from real data" as an
  open product question.
- **"Verify against the real accounts."** The proposal: verify against the base tenant's
  event log (0 new events after a full demo).
- **Order #4821.** Shopify fake orders start at #1001. The proposal: seed an order whose
  `name` is #4821, or change the demo message to an existing order number. Confirm that
  the Shopify node looks up by id or by name.
- **Agent wording.** "Drafted an email to Dana, not sent" needs the product to rewrite the
  model's text. The proposal for the prototype: add the fixed line under the reply
  ("Nothing was sent. 4 changes in this test.") and add a system-prompt line. Do not
  rewrite the text.
- **"Unsupported tools flagged before the run."** The proposal: a static allowlist of
  node types that the gym covers, checked against the agent's tool list when the test
  pane opens.
- **The Support bot.** The seed already has "Order Help Chat" and all five tool nodes.
  Build the Support bot from those tools in `agents.mjs`.

## Open questions, with first answers

1. **Lifetime.** For the prototype, the world lives with the chat. Coming back tomorrow
   works only while the gym process runs, because tenants are in memory. A snapshot
   at gym shutdown already exists.
2. **Starting point.** Every world starts from the seed world today. Real data needs new
   work: a read-through proxy, or an import of the builder's real records. This is the
   product question to raise.
3. **Unsupported tools.** Block them (as proposed). With process-wide DNS, a "run for
   real" option only exists for hosts outside the gym anyway.
4. **Cost and speed.** Creating a tenant takes milliseconds and almost no memory. LLM
   calls are the real cost and do not change.
5. **Credentials.** The gym mints its own credentials for each tenant. The builder's
   credentials are only used to choose the type and account. They are never sent.

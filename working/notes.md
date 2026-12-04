# Test copies prototype: running notes

Branch `emrecaglarid/test-copies-proto` (not committed yet). Local only, behind `N8N_ENV_FEAT_AGENT_TEST_COPIES`.

## How to run it

- **Gym**: `~/.n8n-agent-gym/gym/run-gym.sh`. The base tenant `harborpine` stands in for "the real apps". Snapshot saved 16 Nov, with the Support log sheet.
- **Backend**: `~/.n8n-agent-gym/run-be.sh` on :5680. The flag is set there.
- **Editor**: `cd packages/frontend/editor-ui && VUE_APP_URL_BASE_API=http://localhost:5680/ pnpm serve`. Vite takes :8080 and ignores `--port`.
- **Demo agent**: Support bot (`2HrEEZZp9k16eaLS`). `node seed/agents.mjs` in agent-gym-lab creates or updates it.
- **Acceptance checks**: `node seed/check-test-copies.mjs [--channel]` in agent-gym-lab.

## How it works

1. **Making the copy.** The first message of a test chat calls `TestCopyService.startTurn(threadId)`. This forks the source tenant into `tc-<threadId>`:
   - export a snapshot
   - drop the source's tokens and events
   - rename the tenant id inside the records
   - give the copy its own seed and its own shop subdomain
   - import the snapshot, then issue fresh credentials for the copy

   This takes 30 to 170 ms.
2. **Node tools.** Each node-tool call in that thread gets a decorated `additionalData`, set in `node-tool-factory.ts`:
   - `TestCopyCredentialsHelper` swaps in the copy's credential of the same type. A missing type fails the call.
   - The request hook (`evalLlmMockHandler` seam) refuses any host the gym does not serve, and records each write as a change.
3. **Workflow tools** are skipped in test chats (`skipInTestChats`).
4. **The changes list.** Changes are built from the wire request plus the copy state before the write: Slack channel names, sheet rows, HubSpot properties. It is served at `GET /projects/:p/agents/v2/:a/test-copy/:thread/changes`.
5. **Channel starts.** `clientContext.testChannel` puts the builder's message into the copy's #support as Riley. After the turn, the reply goes into its thread and counts as a change.

## Decisions and shortcuts

- **Reads.** Reads come from the copy, not from live apps. The copy is a full fork of the source account taken when the test starts. With real accounts this becomes "copy the slice the agent can touch, and fetch the rest on first read" (see poc-direction.md). Not built yet.
- **Fail closed, in three places.**
  - A credential that shares any token with the source is dropped. This caught Calendar during the build.
  - Unknown hosts are refused.
  - If the copy can't be made, the turn fails with "Nothing was sent".
- **Where state lives.** All state (copies, changes, test threads, the pending channel) is in memory in one main process. A restart loses the changes lists. Copies are deleted after 24 h.
- **Channel messages.** A channel message is sent to the agent with a one-line context prefix, and that prefix shows in the session history after a reload. The frontend also forgets after a reload which bubbles were channel messages.
- **Defaults on the copy credential.** The copy credential is laid over the builder's stored credential to keep the type defaults (URLs, scopes). Auth fields are replaced. Other stored fields pass through.
- **Sheets grid updates.** `spreadsheets:batchUpdate` (grid growth before an append) is hidden from the list.
- **HubSpot fields.** HubSpot has no `message` property in the gym, just as real HubSpot has none. The demo tool only sets the lifecycle stage.

## Findings about the gym (worth sharing with the gym team)

- **Tenant id inside records.** A snapshot imported under a new id keeps `"tenant":"<old>"` inside records. Sheets then returns 404 for every document.
- **Shop subdomain.** Shopify and Zendesk pick the shop by subdomain index. A fork of the same shop can't be reached until its subdomain is renamed.
- **Tenant view tokens.** `GET /tenants/{t}` `n8n_credentials` can return the source's tokens for a fork, because tokens are derived from `ids.seed`. Use a seed per fork, and issue credentials instead of reading the view.
- **No TTL.** There is no TTL or reaper. `ttl_s` is silently dropped.

## Before this goes beyond a prototype

- **Routing.** Route per request instead of process-wide DNS, so normal runs reach real apps. Test accounts are being set up.
- **Learning from real accounts.** Read the agent's slice from the real accounts when the test starts, and fetch other records on first read.
- **Persistence.** Persist changes with the thread. Multi-main needs shared state.
- **Other tool kinds.** Cover MCP, custom code tools and integrations. They are not routed through the copy today.
- **Read or write.** Use node metadata to tell reads from writes before the run, instead of the HTTP method.
- **Wording.** The UI copy was checked against the decided words. Get a design review of the real screens.

## Checks run

- **Backend unit tests:** `test-copies/__tests__/test-copy-changes.test.ts`, 8 pass.
- **Frontend unit tests:** `testCopy.utils.test.ts`, 8 pass, plus 191 existing agent chat tests.
- **Typecheck:** `tsc --noEmit` on cli shows no errors in the touched files.
- **Acceptance:** chat and `--channel` runs both pass all 5 checks.
- **Browser:** the demo run at :8080 (screenshots in `working/screenshots/`).
- **Left to CI:** ESLint on cli runs out of memory locally. The full typecheck and test suites were not run.
- **Not verified:** the "gym down" path (it needs the shared gym to be stopped), and "unsupported tool flagged before the run" in the UI, because the Support bot has no unsupported tool.

## Start it again (23 Nov)

1. `nohup zsh ~/.n8n-agent-gym/gym/run-gym.sh > ~/.n8n-agent-gym/gym/gym.log 2>&1 &`
2. `nohup zsh ~/.n8n-agent-gym/run-be.sh > ~/.n8n-agent-gym/be.log 2>&1 &` (wait for `localhost:5680/healthz`).
3. `cd packages/frontend/editor-ui && VUE_APP_URL_BASE_API=http://localhost:5680/ pnpm serve` (log `~/.n8n-agent-gym/fe.log`).
4. Open http://localhost:8080, log in with `~/.n8n-agent-gym/login.env`, open Support bot, click Test agent, then New session.
- A backend restart loses the held actions of old sessions (in memory). Start a new session to see them.
- The "Ready to use it for real?" footer is gone in the uncommitted edits of 20 Nov. Its place is the chevron menu next to "Run actions" and the flask menu.

## Held actions line (23 Nov)

The "N tool calls" row stays where it was, between the message and the reply. The held actions get their own line at the end of the reply, so a long reply does not hide them: "4 actions on hold" with small app icons, in the same `N8nAiActivityStepGroup` style as the tool calls. Opened, each held action is an `N8nAiActivityStep` with its preview, and the timeline ends with a primary "Run 4 actions" button. "Open in n8n Chat" lives only in the flask menu. Code: `AgentTestCopyTurnChanges.vue`.
Screenshots: `working/screenshots/held-actions-2026-11-23/`.

## Share with teammates (24 Nov)

URL: https://emres-macbook-air.tailf1af6b.ts.net (Tailscale Funnel, so it is public). Two logins:

1. The browser asks for a basic-auth user and password. They are in `~/.n8n-agent-gym/share-login.env` (chmod 600).
2. Then the n8n sign-in, with the account in `~/.n8n-agent-gym/login.env`.

How it works:

- **Proxy.** `node working/share-proxy.mjs` listens on `127.0.0.1:8790` (pid in `~/.n8n-agent-gym/share-proxy.pid`, log `share-proxy.log`). It checks basic auth, then sets a signed cookie so websockets work in every browser. `/__be/*` goes to the backend on :5680, with Host and Origin set to localhost so the push origin check passes.
- **Frontend.** The proxy serves a production build from `~/.n8n-agent-gym/share-dist`, not vite. In vite dev mode the first load is about 3000 requests, which took 278 s over the Funnel relay. The build takes about 10 s. **Rebuild it after frontend edits**, or teammates see the old UI:
  `cd packages/frontend/editor-ui && VUE_APP_PUBLIC_PATH=/ VUE_APP_URL_BASE_API=/__be/ NODE_OPTIONS=--max-old-space-size=8192 pnpm exec vite build --outDir ~/.n8n-agent-gym/share-dist --emptyOutDir`
  The proxy reads files on each request, but it caches gzip output, so restart the proxy after a rebuild (see below).
- **Dev mode (slow).** `SHARE_MODE=dev node working/share-proxy.mjs` forwards to vite on :8080 instead. It rewrites `VUE_APP_URL_BASE_API` in the served module to `/__be/`.
- **Only the proxy port is exposed.** Funnel points at 8790. :8080 and :5680 are not served by Tailscale.

Config changes: none. Vite, n8n env and `run-be.sh` are unchanged, and :8080 works as before. The only new things are the proxy script, the env file, the dist folder and the Funnel config. To undo: follow "Stop sharing", then `rm -rf ~/.n8n-agent-gym/share-dist ~/.n8n-agent-gym/share-login.env`.

Checked from the public URL (24 Nov, headless Chrome through the Funnel relay IP): 401 with the basic-auth challenge without a password, then n8n sign-in, Personal > Support bot > Test agent, the Maja prompt, and "4 actions on hold". The push websocket upgrades. Screenshots are in `working/screenshots/share-2026-11-24/`.
The `GET .../task-cancellation` 400s in the browser console come from the backend ("Background tasks are not enabled"). They also show on :8080.

Restart the proxy (after a rebuild or a reboot):
`kill $(cat ~/.n8n-agent-gym/share-proxy.pid); nohup node working/share-proxy.mjs > ~/.n8n-agent-gym/share-proxy.log 2>&1 & echo $! > ~/.n8n-agent-gym/share-proxy.pid`

## Stop sharing

1. Turn off Funnel: `tailscale funnel --https=443 off` (check with `tailscale funnel status`, which should print "No serve config").
2. Stop the proxy: `kill $(cat ~/.n8n-agent-gym/share-proxy.pid)`.
3. To change the password, edit `SHARE_PASS` in `~/.n8n-agent-gym/share-login.env` and restart the proxy. This also signs out everyone who has the old cookie.

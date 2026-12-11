import { isRecord } from '@n8n/utils/is-record';

import { safeTestingVariants } from './safeTestingVariants';

const EVENT_GAP_MS = 60;
const STEP_PAUSE_MS = 900;

/**
 * GYM FAKE: the demo only. While `st_mock=1` is on, the test chat gets a scripted reply:
 * the agent reads Linear and Gmail, then sends an email, posts to Slack and updates a
 * Linear issue. The three writes come back held, as the simulation reports them.
 */
const CHAT_STREAM_URL = /\/agents\/v2\/[^/]+\/chat(\?|$)/;

const REPLY_TEXT =
	"I found Maya's duplicate charge on invoice INV-2291 and opened a refund for $49.\n\n" +
	'I emailed Maya to confirm the refund and posted a summary in #support-escalations.\n\n' +
	'I also moved LIN-482 "Duplicate Pro charges" to In Progress and linked this case.';

function buildEvents(sessionId: string, userText: string): unknown[] {
	const executionId = `mock-exec-${Date.now()}`;
	const world = (id: string, toolName: string, input: unknown, output: unknown, write: boolean) => [
		{ type: 'tool-call', toolCallId: id, toolName, input },
		{
			type: 'tool-result',
			toolCallId: id,
			toolName,
			output,
			simulation: write
				? { route: 'simulated', reason: 'served_from_world', evidence: ['world_write'] }
				: { route: 'simulated', reason: 'served_from_world', evidence: ['world_read'] },
		},
	];
	return [
		{ type: 'execution-started', executionId, sessionId, message: userText },
		{ type: 'start-step' },
		...world(
			'call-gmail-search',
			'gmail_search_messages',
			{ query: 'from:maya.chen@acme.io invoice' },
			{ messages: [{ subject: 'Charged twice', from: 'maya.chen@acme.io' }] },
			false,
		),
		...world(
			'call-linear-search',
			'linear_search_issues',
			{ query: 'duplicate charge' },
			{ issues: [{ identifier: 'LIN-482', title: 'Duplicate Pro charges' }] },
			false,
		),
		{ type: 'finish-step' },
		{ type: 'start-step' },
		...world(
			'call-gmail-send',
			'gmail_send_email',
			{
				to: 'maya.chen@acme.io',
				subject: 'Your refund for INV-2291',
				body: 'Hi Maya, we found the duplicate charge and refunded $49. It shows on your card in 3–5 days.',
			},
			{ id: 'msg_18f2', labelIds: ['SENT'] },
			true,
		),
		...world(
			'call-slack-post',
			'slack_post_message',
			{
				channel: '#support-escalations',
				text: 'Refunded $49 to Maya Chen (INV-2291, duplicate Pro charge). Linked to LIN-482.',
			},
			{ ok: true, ts: '1733580000.0001' },
			true,
		),
		...world(
			'call-linear-update',
			'linear_update_issue',
			{ issueId: 'LIN-482', state: 'In Progress', comment: 'New case: Maya Chen, INV-2291' },
			{ success: true },
			true,
		),
		{ type: 'finish-step' },
		{ type: 'start-step' },
		{ type: 'text-start', id: 'text-1' },
		{ type: 'text-delta', id: 'text-1', delta: REPLY_TEXT },
		{ type: 'text-end', id: 'text-1' },
		{ type: 'finish-step' },
		{ type: 'done', executionId },
	];
}

function sseResponse(events: unknown[]): Response {
	const encoder = new TextEncoder();
	const stream = new ReadableStream<Uint8Array>({
		async start(controller) {
			for (const event of events) {
				// GYM FAKE: a tool call or a reply waits a moment first, so each step can be read.
				if (isRecord(event) && (event.type === 'tool-call' || event.type === 'text-start')) {
					await new Promise((resolve) => setTimeout(resolve, STEP_PAUSE_MS));
				}
				controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
				await new Promise((resolve) => setTimeout(resolve, EVENT_GAP_MS));
			}
			controller.close();
		},
	});
	return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
}

let installed = false;

/**
 * Wraps `fetch` once the demo param is on (`st_mock=1`). Without it, the builder never touches
 * `fetch`, and each request checks the param again, so turning it off stops the scripted reply.
 */
export function installSafeTestingMockReply() {
	if (installed || !safeTestingVariants.mock) return;
	installed = true;
	const realFetch = window.fetch.bind(window);
	window.fetch = async (input, init) => {
		const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
		if (
			safeTestingVariants.mock &&
			init?.method === 'POST' &&
			CHAT_STREAM_URL.test(url) &&
			typeof init.body === 'string'
		) {
			const body = JSON.parse(init.body) as { message?: string; sessionId?: string };
			const sessionId = body.sessionId ?? `mock-session-${Date.now()}`;
			return sseResponse(buildEvents(sessionId, body.message ?? ''));
		}
		return await realFetch(input, init);
	};
}

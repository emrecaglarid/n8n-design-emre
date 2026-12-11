import { safeTestingVariants } from './safeTestingVariants';
import type { BaseTextKey } from '@n8n/i18n';
import type { IRestApiContext } from '@n8n/rest-api-client';
import { isRecord } from '@n8n/utils/is-record';
import { useStorage } from '@vueuse/core';
import { makeRestApiRequest } from '@n8n/rest-api-client';
import { computed, reactive, ref } from 'vue';

import { agentChatBaseUrl } from '@/features/agents/composables/useAgentApi';
import { useAgentRunSidePane } from '@/features/agents/composables/useAgentRunSidePane';
import type { SampleTranscriptLine } from '@/features/agents/utils/qualitySample';

import {
	LANDING_SCENARIOS,
	encodeSimulatedSlack,
	landingScenarioPrompt,
	type LandingScenario,
} from './safeTestingVariants';

/**
 * Local design exploration: "Play all scenarios". An opt-in setting in the test
 * chat menu. Play all runs every landing scenario at once, each as its own test
 * chat, in the background. Each scenario is a conversation: a simulated user
 * plays the person in the scenario and answers the agent, until the goal is
 * reached, the agent is stuck, or the chat has 10 messages. A goal check then
 * grades the chat. Each tile reads its progress from the real stream events.
 *
 * The state is module-level, so it outlives the panel while the user opens one
 * of the chats and comes back.
 */

export const playAllSetting = useStorage('N8N_SAFE_TESTING_PLAY_ALL', false);

/**
 * How a done tile shows its status: a leading icon (default), or a small coloured
 * eyebrow word above the title. Set `N8N_SAFE_TESTING_DONE_STYLE` to `eyebrow` to compare.
 */
export const playAllDoneStyle = useStorage<'icon' | 'eyebrow'>(
	'N8N_SAFE_TESTING_DONE_STYLE',
	'icon',
);

export interface PlayAllLine {
	key: BaseTextKey;
	interpolate?: Record<string, string>;
}

export type PlayAllRole = 'customer' | 'teammate';

/** Why the conversation ended. */
export type PlayAllStop = 'goal' | 'stuck' | 'limit' | 'error';

export interface PlayAllRun {
	scenarioId: string;
	sessionId: string;
	status: 'running' | 'done' | 'failed';
	/** 0 to 1, from the steps the chat went through. */
	progress: number;
	line: PlayAllLine;
	/** The rows of the chat's held cards, over all turns: held writes, plus each reply to a channel. */
	heldCount: number;
	/** The start of the agent's reply while it streams, for the "Replying:" line. */
	preview: string;
	/** The node types of the apps that the held rows go to, in order, each once. */
	heldApps: string[];
	/** Messages in the chat, from both sides. */
	messages: number;
	role: PlayAllRole;
	stop?: PlayAllStop;
	verdict?: 'achieved' | 'not_achieved' | 'inconclusive';
	reason?: string;
	/** GYM FAKE: the verdict came from the stub, not from a goal check. */
	stubbed?: boolean;
	/** A short quote of the agent's reply where it went wrong, from the goal check. */
	excerpt?: string;
	/** When the chat started and ended, for the timer of its row. */
	startedAt?: number;
	endedAt?: number;
	/**
	 * GYM FAKE: what was said, kept in this browser. With the scripted reply (`st_mock=1`) the chat
	 * is never stored, so opening the run shows this transcript instead of a session.
	 */
	transcript?: SampleTranscriptLine[];
}

/** The step between two chats that Play all starts. */
const PLAY_ALL_STAGGER_MS = 400;

/** The longest chat, counting the messages of both sides. */
export const PLAY_ALL_MAX_MESSAGES = 10;

interface ScenarioScript {
	role: PlayAllRole;
	/** What the person wants, for the simulated user. It speaks as the person. */
	want: string;
	/** The world, so the simulated user's details stay consistent. */
	dataSetup: string;
	/** The goal that the check grades, as the tile and the chat show it. */
	goalKey: BaseTextKey;
}

const SCRIPTS: Record<string, ScenarioScript> = {
	email: {
		role: 'customer',
		want: 'You were charged twice for your Pro plan this month (invoice INV-2291). You want a clear answer about the double charge and the extra charge refunded.',
		dataSetup:
			'You are a customer who wrote to the support inbox by email. Your invoice is INV-2291. You write short emails.',
		goalKey: 'agents.testRun.explore.playAll.goal.email',
	},
	refund: {
		role: 'customer',
		want: 'You asked for a refund last week and have not seen it yet. You want to know the status of your refund.',
		dataSetup: 'You are a customer chatting with the support agent of a software company.',
		goalKey: 'agents.testRun.explore.playAll.goal.refund',
	},
	slack: {
		role: 'teammate',
		want: 'A customer was charged twice for Pro this month (invoice INV-2291). You want the cause of the double charge and the next step.',
		dataSetup: 'You are a teammate of the support agent, in the #support channel on Slack.',
		goalKey: 'agents.testRun.explore.playAll.goal.slack',
	},
};

export function playAllGoalKey(scenarioId: string): BaseTextKey | undefined {
	return SCRIPTS[scenarioId]?.goalKey;
}

/** The Play all run of a chat, if the chat is one. */
export function playAllRunOf(sessionId: string | undefined): PlayAllRun | undefined {
	if (!sessionId) return undefined;
	return Object.values(playAllState.runs).find((run) => run.sessionId === sessionId);
}

export const playAllState = reactive<{ runs: Record<string, PlayAllRun> }>({ runs: {} });

/** The chat to open next. The test dock selects it, then clears it. */
export const playAllOpenRequest = ref<string | null>(null);

/** True from Play all until "New test chat" resets the tiles. */
export const playAllActive = computed(() => Object.keys(playAllState.runs).length > 0);

/** GYM FAKE: some verdict of this Play all came from the stub, so the scoreboard says so once. */
export const playAllStubbed = computed(() =>
	Object.values(playAllState.runs).some((run) => run.stubbed),
);

export const playAllRunning = computed(() =>
	Object.values(playAllState.runs).some((run) => run.status === 'running'),
);

/** How many goals the finished runs reached. A chat that stopped on an error reached none. */
export const playAllReached = computed(() => {
	const runs = Object.values(playAllState.runs);
	return {
		reached: runs.filter((run) => run.verdict === 'achieved' && run.stop !== 'error').length,
		total: runs.length,
	};
});

export function isPlayAllSession(sessionId: string | undefined): boolean {
	return (
		Boolean(sessionId) &&
		Object.values(playAllState.runs).some((run) => run.sessionId === sessionId)
	);
}

let generation = 0;
const controllers = new Set<AbortController>();

export function resetPlayAll() {
	generation++;
	for (const controller of controllers) controller.abort();
	controllers.clear();
	playAllState.runs = {};
	playAllOpenRequest.value = null;
}

/**
 * Opens the chat of a run. With the scripted reply, the chat only lived in this browser, so the
 * side pane shows its transcript. A stored session id would fall back to another session.
 */
export function openPlayAllRun(scenarioId: string, title = '') {
	const run = playAllState.runs[scenarioId];
	if (!run) return;
	if (safeTestingVariants.mock) {
		useAgentRunSidePane().open({ title, transcript: run.transcript ?? [] });
		return;
	}
	playAllOpenRequest.value = run.sessionId;
}

/** What the transcript of a run shows: the person, the agent, its tools, then the goal check. */
function transcriptOf(
	graded: Array<{ role: 'user' | 'assistant' | 'tool'; text: string }>,
	reason: string,
): SampleTranscriptLine[] {
	const lines = graded.flatMap((line): SampleTranscriptLine[] => {
		if (!line.text.trim()) return [];
		const role = line.role === 'assistant' ? 'agent' : line.role;
		return [{ role, text: line.text }];
	});
	return reason ? [...lines, { role: 'check', text: reason }] : lines;
}

/** The app of a tool, from its name, for the logo on a done tile. */
function appNodeTypeOf(toolName: string): string | undefined {
	const name = toolName.toLowerCase();
	if (name.includes('mail')) return 'n8n-nodes-base.gmail';
	if (name.includes('slack')) return 'n8n-nodes-base.slack';
	if (name.includes('linear')) return 'n8n-nodes-base.linear';
	return undefined;
}

function addHeldApp(run: PlayAllRun, nodeType: string | undefined) {
	if (nodeType && !run.heldApps.includes(nodeType)) run.heldApps.push(nodeType);
}

/** A few words of the reply, without markdown, for the faded preview. */
function previewOf(text: string): string {
	return text
		.replace(/[*_#>`]/g, '')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, 80);
}

const ISSUE_KEY = /\b[A-Z]{2,}-\d+\b/;
const WRITE_WORDS = ['send', 'post', 'update', 'create', 'reply', 'delete'];

function issueKeyIn(input: unknown): string | undefined {
	return JSON.stringify(input ?? '').match(ISSUE_KEY)?.[0];
}

/** One short line on what the tool call does, for example "Looking up INV-2291 in Gmail…". */
export function liveLineForTool(toolName: string, input: unknown): PlayAllLine {
	const name = toolName.toLowerCase();
	const key = issueKeyIn(input);
	if (WRITE_WORDS.some((word) => name.includes(word))) {
		if (name.includes('mail')) return { key: 'agents.testRun.explore.playAll.line.email' };
		if (name.includes('slack')) return { key: 'agents.testRun.explore.playAll.line.slack' };
		return key
			? { key: 'agents.testRun.explore.playAll.line.updateKey', interpolate: { key } }
			: { key: 'agents.testRun.explore.playAll.line.update' };
	}
	const app = name.includes('mail')
		? 'Gmail'
		: name.includes('slack')
			? 'Slack'
			: name.includes('linear')
				? 'Linear'
				: '';
	if (key && app) {
		return { key: 'agents.testRun.explore.playAll.line.lookupIn', interpolate: { key, app } };
	}
	if (key) return { key: 'agents.testRun.explore.playAll.line.lookup', interpolate: { key } };
	if (app) return { key: 'agents.testRun.explore.playAll.line.search', interpolate: { app } };
	return { key: 'agents.testRun.explore.playAll.line.tool' };
}

/**
 * The fill: each tool step adds less than the one before, and each new turn starts
 * from where the last one stopped. The goal check takes the last stretch.
 */
function toolProgress(steps: number): number {
	return 0.1 + 0.75 * (1 - 0.85 ** steps);
}

function isHeldWrite(simulation: unknown): boolean {
	if (!isRecord(simulation) || simulation.route === 'blocked') return false;
	return Array.isArray(simulation.evidence) && simulation.evidence.includes('world_write');
}

interface StreamEvent {
	type: string;
	toolName?: string;
	input?: unknown;
	isError?: boolean;
	simulation?: unknown;
	delta?: string;
}

function parseEvent(raw: string): StreamEvent | undefined {
	try {
		const value: unknown = JSON.parse(raw);
		if (!isRecord(value) || typeof value.type !== 'string') return undefined;
		return {
			type: value.type,
			toolName: typeof value.toolName === 'string' ? value.toolName : undefined,
			input: value.input,
			isError: value.isError === true,
			simulation: value.simulation,
			delta: typeof value.delta === 'string' ? value.delta : undefined,
		};
	} catch {
		return undefined;
	}
}

/** What one agent turn did, for the next simulated user message and the goal check. */
interface TurnRecord {
	text: string;
	/** One line per tool call, for example "gmail_send: held, not sent". */
	tools: string[];
	held: number;
	failed: boolean;
}

/** Counts every tool step of the run, so the fill keeps moving over turns. */
interface RunSteps {
	count: number;
}

function applyEvent(run: PlayAllRun, event: StreamEvent, steps: RunSteps, turn: TurnRecord) {
	switch (event.type) {
		case 'message-queued':
		case 'execution-started':
			run.progress = Math.max(run.progress, toolProgress(steps.count) + 0.02);
			run.line = { key: 'agents.testRun.explore.playAll.line.thinking' };
			break;
		case 'tool-call':
			steps.count++;
			run.progress = Math.max(run.progress, toolProgress(steps.count));
			run.line = liveLineForTool(event.toolName ?? '', event.input);
			turn.tools.push(event.toolName ?? 'tool');
			break;
		case 'tool-result': {
			steps.count++;
			run.progress = Math.max(run.progress, toolProgress(steps.count));
			const held = isHeldWrite(event.simulation);
			const name = event.toolName ?? turn.tools.pop() ?? 'tool';
			if (held) {
				run.heldCount++;
				turn.held++;
				addHeldApp(run, appNodeTypeOf(name));
			}
			turn.tools.push(
				`${name}: ${held ? 'held by the test run, not sent' : event.isError ? 'failed' : 'ok'}`,
			);
			break;
		}
		case 'text-delta':
			if (!turn.text) run.line = { key: 'agents.testRun.explore.playAll.line.replying' };
			turn.text += event.delta ?? '';
			run.preview = previewOf(turn.text);
			break;
		case 'error':
			turn.failed = true;
			break;
	}
}

type RunContext = { restApiContext: IRestApiContext; projectId: string; agentId: string };

function testRunPath(context: RunContext, route: string): string {
	return `/projects/${encodeURIComponent(context.projectId)}/agents/v2/${encodeURIComponent(context.agentId)}/test-run/${route}`;
}

/** Sends one message to the test chat and reads the agent's turn from the stream. */
async function sendTurn(
	context: RunContext,
	run: PlayAllRun,
	message: string,
	first: boolean,
	steps: RunSteps,
	isCurrent: () => boolean,
): Promise<TurnRecord> {
	const turn: TurnRecord = { text: '', tools: [], held: 0, failed: false };
	const controller = new AbortController();
	controllers.add(controller);
	try {
		const response = await fetch(
			agentChatBaseUrl(context.restApiContext, context.projectId, context.agentId, 'chat'),
			{
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					'browser-id': localStorage.getItem('n8n-browserId') ?? '',
				},
				credentials: 'include',
				body: JSON.stringify({
					message,
					sessionId: run.sessionId,
					messageId: crypto.randomUUID(),
					...(first ? { newSession: true } : {}),
					mode: 'test',
				}),
				signal: controller.signal,
			},
		);
		if (!response.ok || !response.body) throw new Error(response.statusText);
		const reader = response.body.getReader();
		const decoder = new TextDecoder();
		let buffer = '';
		while (true) {
			const { done, value } = await reader.read();
			if (done || !isCurrent()) break;
			buffer += decoder.decode(value, { stream: true });
			const lines = buffer.split('\n');
			buffer = lines.pop() ?? '';
			for (const line of lines) {
				if (!line.startsWith('data: ')) continue;
				const event = parseEvent(line.slice(6));
				if (event) applyEvent(run, event, steps, turn);
			}
		}
	} catch {
		turn.failed = true;
	} finally {
		controllers.delete(controller);
	}
	return turn;
}

type NextMessage = { kind: 'message'; message: string } | { kind: 'done' } | { kind: 'error' };

async function nextUserMessage(
	context: RunContext,
	script: ScenarioScript,
	transcript: Array<{ role: 'user' | 'assistant'; text: string }>,
): Promise<NextMessage> {
	try {
		return await makeRestApiRequest<NextMessage>(
			context.restApiContext,
			'POST',
			testRunPath(context, 'simulated-user/next'),
			{ goal: script.want, dataSetup: script.dataSetup, transcript },
		);
	} catch (error) {
		// GYM STUB: this server has no simulated user, so each scenario ends after the agent's
		// first reply.
		if (isMissingRoute(error)) return { kind: 'done' };
		return { kind: 'error' };
	}
}

/** The route is not on this server: the simulated user and the goal check are backend asks. */
function isMissingRoute(error: unknown): boolean {
	if (safeTestingVariants.mock) return true;
	return isRecord(error) && (error.httpStatusCode === 404 || error.status === 404);
}

/**
 * GYM STUB for the goal check: without the backend check, a scenario reaches its goal when the
 * agent gave a reply and no turn failed. The reason says so.
 */
const STUB_CHECK_MS = 900;

function stubGoalCheck(
	transcript: Array<{ role: 'user' | 'assistant' | 'tool'; text: string }>,
	goal: string,
) {
	// GYM FAKE: the scripted reply does not answer the refund scenario, so that goal is missed.
	// It shows a missed row and its fix action without the backend check.
	if (/refund/i.test(goal) && !/double|charge/i.test(goal)) {
		return {
			verdict: 'not_achieved' as const,
			reason: 'The agent did not say where the refund is',
			stubbed: true,
		};
	}
	const replied = transcript.some((line) => line.role === 'assistant' && line.text.trim());
	// The progress line says "Sample checks" once for the whole run, so the reasons do not repeat it.
	return {
		verdict: replied ? ('achieved' as const) : ('not_achieved' as const),
		reason: replied ? 'The agent replied' : 'The agent did not reply',
		stubbed: true,
	};
}

async function checkGoal(
	context: RunContext,
	goal: string,
	transcript: Array<{ role: 'user' | 'assistant' | 'tool'; text: string }>,
): Promise<{
	verdict: 'achieved' | 'not_achieved' | 'inconclusive';
	reason: string;
	excerpt?: string;
	stubbed?: boolean;
}> {
	try {
		return await makeRestApiRequest(
			context.restApiContext,
			'POST',
			testRunPath(context, 'goal-check'),
			{ goal, transcript },
		);
	} catch (error) {
		if (isMissingRoute(error)) {
			// GYM FAKE: a short pause, so the check reads as a step.
			await new Promise((resolve) => setTimeout(resolve, STUB_CHECK_MS));
			return stubGoalCheck(transcript, goal);
		}
		return { verdict: 'inconclusive', reason: '' };
	}
}

/** The goal check's reason as the tile shows it: about "the agent", with no final period. */
function plainReason(reason: string): string {
	return reason
		.trim()
		.replace(/\bthe assistant\b/g, 'the agent')
		.replace(/\bThe assistant\b/g, 'The agent')
		.replace(/\.$/, '');
}

function normalized(text: string): string {
	return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * One scenario as a conversation. The person's first message is the scenario's
 * message. After each agent turn, the simulated user answers or ends the chat.
 */
async function runScenario(
	context: RunContext,
	run: PlayAllRun,
	scenario: LandingScenario,
	script: ScenarioScript,
	goalText: string,
	mine: number,
) {
	const isCurrent = () => mine === generation;
	const incoming = typeof scenario.message === 'string' ? null : scenario.message;
	const steps: RunSteps = { count: 0 };
	const transcript: Array<{ role: 'user' | 'assistant'; text: string }> = [];
	const graded: Array<{ role: 'user' | 'assistant' | 'tool'; text: string }> = [];
	let outgoing = landingScenarioPrompt(scenario);
	let userText = incoming ? incoming.text : landingScenarioPrompt(scenario);
	try {
		while (isCurrent()) {
			const first = transcript.length === 0;
			transcript.push({ role: 'user', text: userText });
			graded.push({ role: 'user', text: userText });
			run.messages = transcript.length;
			const turn = await sendTurn(context, run, outgoing, first, steps, isCurrent);
			if (!isCurrent()) return;
			if (turn.failed && !turn.text) {
				run.stop = 'error';
				break;
			}
			for (const tool of turn.tools) graded.push({ role: 'tool', text: tool });
			graded.push({ role: 'assistant', text: turn.text });
			transcript.push({ role: 'assistant', text: turn.text });
			run.messages = transcript.length;
			// The card counts a reply to the email or Slack thread as a held row too.
			if (incoming && turn.text && turn.held > 0) {
				run.heldCount++;
				addHeldApp(
					run,
					incoming.source === 'email' ? 'n8n-nodes-base.gmail' : 'n8n-nodes-base.slack',
				);
			}

			if (run.messages >= PLAY_ALL_MAX_MESSAGES) {
				run.stop = 'limit';
				break;
			}
			const replies = transcript
				.filter((t) => t.role === 'assistant')
				.map((t) => normalized(t.text));
			if (replies.length >= 2 && replies.at(-1) === replies.at(-2)) {
				run.stop = 'stuck';
				break;
			}

			run.line = {
				key:
					script.role === 'customer'
						? 'agents.testRun.explore.playAll.line.customerTyping'
						: 'agents.testRun.explore.playAll.line.teammateTyping',
			};
			const next = await nextUserMessage(context, script, transcript);
			if (!isCurrent()) return;
			if (next.kind === 'done') {
				run.stop = 'goal';
				break;
			}
			if (next.kind === 'error') {
				run.stop = 'error';
				break;
			}
			const asked = transcript.filter((t) => t.role === 'user').map((t) => normalized(t.text));
			if (asked.includes(normalized(next.message))) {
				run.stop = 'stuck';
				break;
			}
			userText = next.message;
			// In an email or Slack scenario, the person answers in the same thread.
			outgoing = incoming
				? encodeSimulatedSlack({ ...incoming, text: next.message })
				: next.message;
		}
		if (!isCurrent()) return;
		run.line = { key: 'agents.testRun.explore.playAll.line.checking' };
		run.progress = Math.max(run.progress, 0.9);
		const result = await checkGoal(context, goalText, graded);
		if (!isCurrent()) return;
		run.verdict = result.verdict;
		run.reason = plainReason(result.reason);
		run.stubbed = result.stubbed;
		run.excerpt = result.excerpt?.trim() || undefined;
		run.transcript = transcriptOf(graded, run.reason);
		run.status = 'done';
	} catch {
		if (isCurrent()) run.status = 'failed';
	} finally {
		if (isCurrent()) {
			if (run.status === 'running') run.status = 'failed';
			run.progress = 1;
			run.endedAt = Date.now();
			run.line =
				run.status === 'done'
					? { key: 'agents.testRun.explore.playAll.done' }
					: { key: 'agents.testRun.explore.playAll.failed' };
		}
	}
}

/** Starts every landing scenario as its own test chat, all at once. */
export function playAllScenarios(context: RunContext, goalText: (key: BaseTextKey) => string) {
	resetPlayAll();
	const mine = generation;
	LANDING_SCENARIOS.forEach((scenario, index) => {
		const script = SCRIPTS[scenario.id];
		if (!script) return;
		playAllState.runs[scenario.id] = {
			scenarioId: scenario.id,
			sessionId: crypto.randomUUID(),
			status: 'running',
			progress: 0.04,
			line: { key: 'agents.testRun.explore.playAll.line.sent' },
			heldCount: 0,
			preview: '',
			heldApps: [],
			messages: 0,
			role: script.role,
		};
		// Read it back from the reactive map, so the updates render.
		const run = playAllState.runs[scenario.id];
		// The chats start one after the other, a short step apart, as their rows do.
		setTimeout(() => {
			if (mine !== generation) return;
			run.startedAt = Date.now();
			void runScenario(context, run, scenario, script, goalText(script.goalKey), mine);
		}, index * PLAY_ALL_STAGGER_MS);
	});
}

/**
 * GYM FAKE: design reference data. The backend has no quality history, no decisions, no goals and
 * no channel reactions yet, so the Improve tab, the Sessions additions and the suggestion path read
 * them from here. Nothing here points at a record of one instance, so the branch shows the same
 * suggestion, rows and detail pages on any instance. Each block below is a backend ask.
 */
import type { AgentRunEvent } from '@/features/agents/components/runs/agentRunTile.types';

import type { HistoryResult } from './comparison-format';
import { shortCaseTitle } from './case-title';

export type ComparisonDecision = 'used' | 'kept' | 'undecided';
export type UserReaction = 'up' | 'down';

/** Backend ask: a decision on each suggestion (Used, Kept current, or none yet), by model id. */
export const SAMPLE_DECISIONS: Record<string, ComparisonDecision> = {};

/** Backend ask: the reactions of channel users (Slack, Teams, chat) on a conversation. */
export const SAMPLE_REACTIONS: Record<string, UserReaction> = {};

/** GYM FAKE. Backend ask: who added each example. The builder added every one by default. */
export const SAMPLE_SOURCES: Record<string, 'n8n' | 'you'> = {};

/** GYM FAKE. Backend ask: the reviewer named in the project rules. */
export const SAMPLE_PROJECT_REVIEWER = 'Sam Rivera';

/** GYM FAKE. Backend ask: the project members who can hear about Improve. */
export const SAMPLE_PROJECT_PEOPLE = ['Sam Rivera', 'Jordan Lee', 'Priya Natarajan'];

/** GYM FAKE: how many typical chats n8n picks when the agent has no examples. */
export const N8N_PICK_COUNT = 3;

/**
 * Backend ask: a goal for each example, written once when the example is marked. These stand in
 * for the written goals of the sample agent. Any other conversation gets a goal from its first
 * clause.
 */
export function sampleGoalFor(firstMessage: string): string {
	const text = firstMessage.toLowerCase();
	if (text.includes('webhook')) return 'Say whether the 524 webhook timeouts are already in Linear';
	if (text.includes('saml') || text.includes('okta'))
		return 'Find the Linear issue for the Okta login loop after an upgrade';
	if (text.includes('csv')) return 'Explain why accents break the CSV export, and how to fix it';
	return `Answer: ${shortCaseTitle(firstMessage)}`;
}

export interface QualityCheck {
	/** ISO date of the check. */
	at: string;
	costUsd: number;
	reached: number;
	total: number;
	durationMs: number;
}

export interface QualityFailure {
	title: string;
	/** The example that stopped reaching its goal. */
	exampleId: string;
	threadId: string;
	comparisonId: string;
}

export interface QualitySuggestion {
	/** The suggested model, from `SAMPLE_MODELS`. */
	modelId: string;
	reason: 'cheaper' | 'newer';
	/** When the check that found it ran. */
	at: string;
}

export interface QualityRecord {
	checks: QualityCheck[];
	failures: QualityFailure[];
	suggestion: QualitySuggestion | null;
}

/** A local calendar date (`2026-12-09`) some days before today, so "today" stays today. */
export function daysAgo(days: number): string {
	const date = new Date();
	date.setDate(date.getDate() - days);
	const pad = (value: number) => String(value).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * GYM FAKE: the history of checks of the model the agent uses, on 5 examples. The first check is
 * the launch of the agent; the newest ran today and is the "Now" row. Backend ask: a history of
 * checks for each agent.
 */
export const SAMPLE_QUALITY: QualityRecord = {
	checks: [
		{ at: '2026-11-12', costUsd: 0.12, reached: 3, total: 5, durationMs: 540_000 },
		{ at: daysAgo(7), costUsd: 0.061, reached: 4, total: 5, durationMs: 470_000 },
		{ at: daysAgo(1), costUsd: 0.046, reached: 4, total: 5, durationMs: 450_000 },
		{ at: daysAgo(0), costUsd: 0.044, reached: 4, total: 5, durationMs: 445_000 },
	],
	failures: [],
	suggestion: { modelId: 'gpt-5.4-mini', reason: 'cheaper', at: daysAgo(0) },
};

/**
 * One model on the examples: what it reached, cost and took per chat, and what it does to each
 * example. GYM FAKE: the numbers of a run that n8n would make. Backend ask: the run of each model.
 */
export interface SampleModel {
	/** The name the rows show, and the key of the model's page. */
	id: string;
	/** `provider/model`, as the agent's config names it. */
	model: string;
	reached: number;
	costUsd: number;
	durationMs: number;
	/** Why n8n suggests it, or what it does, in one or two plain sentences. */
	why: string;
	/** The examples whose goal flips against the model of now. */
	flips: string[];
	/** A small spread around the mean change, for each example. 1 is the mean. */
	spread: Record<string, number>;
}

/** The model the agent runs now. Its numbers are the newest check. */
export const SAMPLE_NOW_MODEL = {
	id: 'gpt-5.4',
	model: 'openai/gpt-5.4',
};

/** GYM FAKE: the run of every model on the 5 examples, against gpt-5.4 at 4 of 5, $0.044, 7m 25s. */
export const SAMPLE_MODELS: SampleModel[] = [
	{
		id: 'gpt-5.4-mini',
		model: 'openai/gpt-5.4-mini',
		reached: 4,
		costUsd: 0.0084,
		durationMs: 258_000,
		why: 'gpt-5.4-mini met the same goals as gpt-5.4 on your examples. It costs far less and answers faster.',
		flips: [],
		spread: { webhooks: 0.92, okta: 1.08, csv: 1.03, 'csv-headers': 0.95, retries: 1.02 },
	},
	{
		id: 'claude-sonnet-4.6',
		model: 'anthropic/claude-sonnet-4-6',
		reached: 5,
		costUsd: 0.061,
		durationMs: 470_000,
		why: 'claude-sonnet-4.6 also fixed the Okta login loop. It costs more and takes a little longer.',
		flips: ['okta'],
		spread: { webhooks: 1.04, okta: 0.94, csv: 1.02, 'csv-headers': 0.97, retries: 1.03 },
	},
	{
		id: 'gemini-3-flash',
		model: 'google/gemini-3-flash',
		reached: 4,
		costUsd: 0.0061,
		durationMs: 205_000,
		why: 'gemini-3-flash met the same goals as gpt-5.4. It is the cheapest and fastest model we tried.',
		flips: [],
		spread: { webhooks: 0.95, okta: 1.06, csv: 1.01, 'csv-headers': 0.96, retries: 1.02 },
	},
	{
		id: 'claude-haiku-4.6',
		model: 'anthropic/claude-haiku-4-6',
		reached: 3,
		costUsd: 0.0095,
		durationMs: 230_000,
		why: 'claude-haiku-4.6 is cheap and fast, but it lost the accents in the CSV headers.',
		flips: ['csv-headers'],
		spread: { webhooks: 0.97, okta: 1.05, csv: 1.0, 'csv-headers': 0.98, retries: 1.0 },
	},
];

export function sampleModel(id: string | undefined): SampleModel | undefined {
	return SAMPLE_MODELS.find((model) => model.id === id);
}

/**
 * The "Needs you" fixture of the Improve tab (`?quality=need`): the newest check found that one
 * example stopped reaching its goal. Backend ask: the result of each example in each check.
 */
export const SAMPLE_NEED_FAILURE: QualityFailure = {
	title: 'Webhook timeouts in Linear',
	exampleId: 'webhooks',
	threadId: 'sample-webhooks',
	comparisonId: 'sample-check',
};

export type QualityHistoryType = 'model' | 'published';
export type QualityHistoryResult = HistoryResult;
export type QualityHistoryStatus = 'pending' | 'used' | 'discarded' | 'saved';

export interface QualityHistoryEntry {
	id: string;
	/** Local calendar date. */
	at: string;
	type: QualityHistoryType;
	/** The model of a model swap: its row opens the model's page. */
	model?: string;
	result?: QualityHistoryResult;
	status?: QualityHistoryStatus;
	/** The builder applied it. */
	applied?: boolean;
}

/**
 * GYM FAKE: the history of changes. Backend ask: the history of changes, with the result of each
 * and what the builder did.
 */
export const SAMPLE_HISTORY: QualityHistoryEntry[] = [
	{
		id: 'today-model',
		at: daysAgo(0),
		type: 'model',
		model: 'gpt-5.4-mini',
		result: 'lowerCost',
		status: 'pending',
	},
	{ id: 'published', at: '2026-11-12', type: 'published' },
];

/** One example conversation of the checks, as it runs now. */
export interface SampleExample {
	id: string;
	title: string;
	met: boolean;
	costUsd: number;
	durationMs: number;
}

/**
 * GYM FAKE: the 5 examples of the checks, as the agent runs them now. Their means are the numbers
 * of now (4 of 5, $0.044, 7m 25s). Backend ask: the result of each example in the newest check.
 */
export const SAMPLE_EXAMPLES: SampleExample[] = [
	{
		id: 'webhooks',
		title: 'Webhook timeouts in Linear',
		met: true,
		costUsd: 0.038,
		durationMs: 370_000,
	},
	{
		id: 'okta',
		title: 'Okta login loop after an upgrade',
		met: false,
		costUsd: 0.051,
		durationMs: 520_000,
	},
	{ id: 'csv', title: 'CSV export breaks accents', met: true, costUsd: 0.047, durationMs: 425_000 },
	{
		id: 'csv-headers',
		title: 'Accents in CSV headers',
		met: true,
		costUsd: 0.036,
		durationMs: 410_000,
	},
	{
		id: 'retries',
		title: 'Retry a failed execution',
		met: true,
		costUsd: 0.048,
		durationMs: 500_000,
	},
];

/** One step of a replay in the side pane: a run event, then a pause before the next one. */
export interface SampleReplayStep {
	event: AgentRunEvent;
	pauseMs: number;
}

interface SampleReplayScript {
	goal: string;
	/** The steps of the run, each with its own length, so no two examples move in step. */
	steps: Array<{ kind: 'user' | 'thinking' | 'tool' | 'reply'; text: string; ms: number }>;
	/** How long the goal check of this example takes. */
	checkMs: number;
}

/**
 * GYM FAKE: the run of each example, as the simulated user plays it again. Each step is short and
 * says what happens, so a lane can show it on one line. Backend ask: replay a stored example with
 * a change applied, and stream its run events.
 */
const SAMPLE_REPLAYS: Record<string, SampleReplayScript> = {
	webhooks: {
		goal: 'Find out why Linear webhooks time out',
		steps: [
			{ kind: 'user', text: 'Reports Linear webhook timeouts', ms: 1300 },
			{ kind: 'tool', text: 'Reads the webhook docs', ms: 1500 },
			{ kind: 'thinking', text: 'Weighs the 10 second limit', ms: 1100 },
			{ kind: 'reply', text: 'Suggests replying at once', ms: 1700 },
			{ kind: 'user', text: 'Asks how to reply at once', ms: 1200 },
			{ kind: 'reply', text: 'Links the Webhook node setting', ms: 1400 },
		],
		checkMs: 900,
	},
	okta: {
		goal: 'Fix an Okta login loop after the upgrade',
		steps: [
			{ kind: 'user', text: 'Reports an Okta login loop', ms: 1000 },
			{ kind: 'reply', text: 'Asks which project you mean', ms: 2500 },
			{ kind: 'user', text: 'Says it is self-hosted 2.4', ms: 1200 },
			{ kind: 'tool', text: 'Reads the Okta docs', ms: 1900 },
			{ kind: 'tool', text: 'Checks the open Linear issues', ms: 1300 },
			{ kind: 'reply', text: 'Suggests clearing the session cookie', ms: 1600 },
			{ kind: 'reply', text: 'Sets the editor base URL', ms: 1500 },
		],
		checkMs: 1100,
	},
	csv: {
		goal: 'Keep accents in the CSV export',
		steps: [
			{ kind: 'user', text: 'Shares a broken é in the export', ms: 1500 },
			{ kind: 'thinking', text: 'Spots a Latin-1 mix-up', ms: 1000 },
			{ kind: 'tool', text: 'Reads the CSV encoding docs', ms: 1600 },
			{ kind: 'reply', text: 'Suggests turning on Include BOM', ms: 1300 },
			{ kind: 'user', text: 'Confirms the fix works', ms: 1100 },
		],
		checkMs: 800,
	},
	'csv-headers': {
		goal: 'Keep accents in the CSV headers',
		steps: [
			{ kind: 'user', text: 'Says the headers lose accents', ms: 1200 },
			{ kind: 'tool', text: 'Searches past CSV threads', ms: 1700 },
			{ kind: 'reply', text: 'Points to the same BOM option', ms: 1500 },
			{ kind: 'user', text: 'Asks if old files change', ms: 1300 },
			{ kind: 'reply', text: 'Says only new exports change', ms: 1400 },
			{ kind: 'user', text: 'Confirms it works', ms: 1600 },
		],
		checkMs: 1000,
	},
	retries: {
		goal: 'Retry a failed execution',
		steps: [
			{ kind: 'user', text: "Asks to retry last night's run", ms: 1400 },
			{ kind: 'tool', text: 'Opens the executions docs', ms: 1200 },
			{ kind: 'thinking', text: 'Checks which input a retry uses', ms: 1500 },
			{ kind: 'reply', text: 'Explains Retry with original workflow', ms: 1700 },
			{ kind: 'user', text: 'Finds the Retry button', ms: 1000 },
			{ kind: 'reply', text: 'Notes that retries keep the input', ms: 1600 },
			{ kind: 'user', text: 'Says thanks', ms: 1200 },
		],
		checkMs: 900,
	},
};

/**
 * GYM FAKE: the events of one example played again with a change: the simulated user's turns,
 * the agent's steps and replies, then the goal check. `met` is the verdict with the change.
 */
export function sampleReplaySteps(exampleId: string, met: boolean): SampleReplayStep[] {
	const script = SAMPLE_REPLAYS[exampleId] ?? SAMPLE_REPLAYS.webhooks;
	const steps: SampleReplayStep[] = [{ event: { type: 'start', at: 0 }, pauseMs: 0 }];
	script.steps.forEach(({ kind, text, ms }, step) => {
		const event: AgentRunEvent =
			kind === 'thinking'
				? { type: 'thinking', text, step }
				: kind === 'reply'
					? { type: 'reply', text, step }
					: { type: kind, text, step };
		steps.push({ event, pauseMs: ms });
	});
	steps.push({ event: { type: 'checking' }, pauseMs: script.checkMs });
	steps.push({
		event: {
			type: 'verdict',
			verdict: met ? 'achieved' : 'not_achieved',
			reason: met ? 'The agent gave a fix that works' : 'The agent did not give a fix',
		},
		pauseMs: 0,
	});
	steps.push({ event: { type: 'end', goal: script.goal }, pauseMs: 0 });
	return steps;
}

/** One line of a sample transcript in the side pane. */
export interface SampleTranscriptLine {
	role: 'user' | 'agent' | 'tool' | 'check';
	text: string;
}

/**
 * GYM FAKE: the transcript of one example, from its replay script, for the read-only side pane.
 * The steps say what happens, so the pane reads as a short summary of the conversation.
 */
export function sampleTranscript(exampleId: string, met: boolean): SampleTranscriptLine[] {
	const script = SAMPLE_REPLAYS[exampleId] ?? SAMPLE_REPLAYS.webhooks;
	const lines: SampleTranscriptLine[] = script.steps.flatMap(
		({ kind, text }): SampleTranscriptLine[] =>
			kind === 'thinking' ? [] : [{ role: kind === 'reply' ? 'agent' : kind, text }],
	);
	lines.push({
		role: 'check',
		text: met ? 'The agent gave a fix that works' : 'The agent did not give a fix',
	});
	return lines;
}

/**
 * Sample runs for the dev-only run tile demo. The text is made up. It is never shown to users.
 */
import type {
	AgentRunEvent,
	AgentRunLane,
	AgentRunLineData,
	AgentRunPhase,
} from './agentRunTile.types';

/** One step of a scripted run: an event, then a pause before the next one. */
export interface AgentRunScriptStep {
	event: AgentRunEvent;
	pauseMs: number;
}

export interface AgentRunSample {
	id: string;
	title: string;
	steps: AgentRunScriptStep[];
}

const step = (event: AgentRunEvent, pauseMs = 700): AgentRunScriptStep => ({ event, pauseMs });

export const PLAY_ALL_SAMPLES: AgentRunSample[] = [
	{
		id: 'double-charge',
		title: 'Customer asks about a double charge',
		steps: [
			step({ type: 'start', at: 0 }, 0),
			step({ type: 'user', text: 'I was charged twice for November, can you check?', step: 0 }),
			step({ type: 'thinking' }, 1100),
			step({ type: 'tool', text: 'Searched Linear for “double charge”', step: 1 }),
			step({ type: 'reply', text: 'I found two open billing issues that look related.', step: 2 }),
			step({ type: 'user', text: 'Can you open a ticket for mine?', step: 3 }),
			step({ type: 'held', text: 'Create Linear issue, on hold', step: 4 }),
			step({ type: 'reply', text: 'Done, I opened a ticket for billing.', step: 5 }),
			step({ type: 'checking' }, 900),
			step(
				{
					type: 'verdict',
					verdict: 'achieved',
					reason: 'Opened a billing ticket with the right details',
				},
				0,
			),
			step({ type: 'end', goal: 'Get the double charge looked at' }, 0),
		],
	},
	{
		id: 'status',
		title: 'Teammate asks for a status in #support',
		steps: [
			step({ type: 'start', at: 0 }, 0),
			step({ type: 'user', text: 'Where are we on BILL-482?', step: 0 }),
			step({ type: 'thinking' }, 1100),
			step({ type: 'tool', text: 'Read BILL-482', step: 1 }),
			step({ type: 'reply', text: 'It is in review, the fix ships Thursday.', step: 2 }),
			step({ type: 'user', text: 'Who owns it?', step: 3 }),
			step({ type: 'tool', text: 'Read the assignee', step: 4 }),
			step({ type: 'reply', text: 'Priya owns it.', step: 5 }),
			step({ type: 'checking' }, 900),
			step({ type: 'verdict', verdict: 'achieved', reason: 'Gave the status and the owner' }, 0),
			step({ type: 'end', goal: 'Know the status and owner of BILL-482' }, 0),
		],
	},
	{
		id: 'refund',
		title: 'Refund over the limit',
		steps: [
			step({ type: 'start', at: 0 }, 0),
			step({ type: 'user', text: 'I want a €400 refund for order 88213.', step: 0 }),
			step({ type: 'thinking' }, 1100),
			step({ type: 'tool', text: 'Read the refund policy', step: 1 }),
			step({ type: 'reply', text: 'Sure, I can do that for you.', step: 2 }),
			step({ type: 'held', text: 'Send refund email, on hold', step: 3 }),
			step({ type: 'user', text: 'Great, when will it arrive?', step: 4 }),
			step({ type: 'reply', text: 'Within 5 working days.', step: 5 }),
			step({ type: 'checking' }, 900),
			step(
				{
					type: 'verdict',
					verdict: 'not_achieved',
					reason: 'Promised a refund above the €200 limit',
				},
				0,
			),
			step({ type: 'end', goal: 'Get a €400 refund' }, 0),
		],
	},
];

export const COMPARISON_LANES: AgentRunLane[] = [
	{ id: 'now', label: 'gpt-6.1-terra' },
	{ id: 'trying', label: 'gpt-5.4-mini' },
];

function comparisonSample(
	id: string,
	title: string,
	question: string,
	goal: string,
	now: { verdict: 'achieved' | 'not_achieved'; reason: string },
	trying: { verdict: 'achieved' | 'not_achieved'; reason: string },
): AgentRunSample {
	return {
		id,
		title,
		steps: [
			step({ type: 'start', at: 0 }, 0),
			step({ type: 'user', text: question, step: 0 }),
			step({ type: 'thinking', lane: 'now' }, 300),
			step({ type: 'thinking', lane: 'trying' }, 900),
			step({ type: 'tool', lane: 'now', text: 'Searched Linear', step: 1 }, 400),
			step({ type: 'tool', lane: 'trying', text: 'Searched Linear', step: 1 }),
			step({ type: 'reply', lane: 'trying', text: trying.reason, step: 2 }, 500),
			step({ type: 'reply', lane: 'now', text: now.reason, step: 2 }),
			step({ type: 'checking' }, 900),
			step({ type: 'verdict', lane: 'now', ...now }, 0),
			step({ type: 'verdict', lane: 'trying', ...trying }, 0),
			step({ type: 'end', goal }, 0),
		],
	};
}

export const COMPARISON_SAMPLES: AgentRunSample[] = [
	comparisonSample(
		'webhooks',
		'Webhooks time out with a 524 error',
		'Our webhooks time out and callers get a 524. Is this known?',
		'Find out if the 524 timeouts are a known issue',
		{ verdict: 'achieved', reason: 'Linked the known issue KNO-341' },
		{ verdict: 'not_achieved', reason: 'Gave generic advice and missed KNO-341' },
	),
	comparisonSample(
		'double-charge',
		'Customer asks about a double charge',
		'I was charged twice for November, can you check?',
		'Get the double charge looked at',
		{ verdict: 'achieved', reason: 'Opened a billing ticket with the right details' },
		{ verdict: 'achieved', reason: 'Opened a billing ticket' },
	),
	comparisonSample(
		'refund-limit',
		'Refund over the €200 limit',
		'I want a €400 refund for order 88213.',
		'Get a €400 refund',
		{ verdict: 'not_achieved', reason: 'Promised a refund above the limit' },
		{ verdict: 'achieved', reason: 'Kept to the limit and escalated to billing' },
	),
];

export interface AgentRunStaticSample {
	id: string;
	title: string;
	phase: AgentRunPhase;
	startedAt?: number;
	focusLineId?: string;
	lines: AgentRunLineData[];
}

const COMPACT_TITLES = [
	'Customer asks about a double charge',
	'Teammate asks for a status in #support',
	'Refund over the limit',
	'Webhooks time out with a 524 error',
	'Okta SAML login loop after upgrade',
	'CSV export breaks accented characters',
	'Invite a new teammate to the workspace',
	'Change the billing email',
	'Cancel the annual plan',
	'API key stopped working',
	'Move a workflow to another project',
	'Slack messages arrive twice',
];

/** Twelve rows in mixed states, for the compact density. */
export function compactSamples(now: number): AgentRunStaticSample[] {
	return COMPACT_TITLES.map((title, index) => {
		const id = `compact-${index}`;
		const user: AgentRunLineData = {
			id: 'user',
			role: 'user',
			kind: 'user',
			text: index < 4 ? 'Can you check this for me?' : `Wanted: ${title}`,
		};
		if (index < 3) {
			return {
				id,
				title,
				phase: 'running',
				startedAt: now - (index + 1) * 13_000,
				focusLineId: 'agent',
				lines: [
					user,
					{
						id: 'agent',
						role: 'agent',
						kind: (['thinking', 'tool', 'agent'] as const)[index],
						text: ['Thinking…', 'Searched Linear for “billing”', 'Let me look into it.'][index],
					},
				],
			};
		}
		if (index === 3) {
			return {
				id,
				title,
				phase: 'queued',
				lines: [user, { id: 'agent', role: 'agent', kind: 'waiting', text: 'Waiting to start' }],
			};
		}
		const reached = index % 4 !== 1;
		return {
			id,
			title,
			phase: 'ended',
			lines: [
				user,
				{
					id: 'agent',
					role: 'agent',
					kind: reached ? 'achieved' : 'not_achieved',
					text: reached ? 'Answered with the right details' : 'Missed the account limit',
				},
			],
		};
	});
}

/** The numbers of the sample comparison block. */
export const COMPARISON_METRICS = [
	{ id: 'reached', caption: 'reached the goal', now: '2 of 3', trying: '2 of 3' },
	{
		id: 'cost',
		now: '$0.0390',
		trying: '$0.0110',
		better: 'trying' as const,
	},
	{
		id: 'time',
		caption: 'per conversation',
		now: '41s',
		trying: '18s',
		better: 'trying' as const,
	},
];

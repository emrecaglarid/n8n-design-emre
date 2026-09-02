export type SessionReviewStatus = 'approved' | 'open' | 'not-reviewed';

export interface SessionReview {
	status: SessionReviewStatus;
	openCount: number;
	reviewerIds: string[];
	tail: string;
}

export interface MockSessionRow {
	id: string;
	request: string;
	createdAt: string;
	review: SessionReview;
}

function stableHash(value: string): number {
	let hash = 0;
	for (const character of value) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
	return hash;
}

/** Stable prototype review metadata until session reviews come from the API. */
export function reviewFor(threadId: string): SessionReview {
	const bucket = stableHash(threadId) % 8;

	if (bucket === 0) {
		return {
			status: 'open',
			openCount: 2,
			reviewerIds: ['anna', 'rule-no-eta'],
			tail: 'summary needs review',
		};
	}

	if (bucket <= 5) {
		const reviewerIds = [['you'], ['tester'], ['anna'], ['you', 'tester'], ['tester', 'anna']][
			bucket - 1
		];
		return {
			status: 'approved',
			openCount: 0,
			reviewerIds,
			tail: 'summary looked right',
		};
	}

	return {
		status: 'not-reviewed',
		openCount: 0,
		reviewerIds: [],
		tail: 'not opened yet',
	};
}

function atLocalTime(daysAgo: number, hour: number, minute: number): string {
	const date = new Date();
	date.setDate(date.getDate() - daysAgo);
	date.setHours(hour, minute, 0, 0);
	return date.toISOString();
}

export const MOCK_SESSION_ROWS: MockSessionRow[] = [
	{
		id: 'mock-session-billing',
		request: 'Can you summarize the customer problem from the thread about the billing issue…',
		createdAt: atLocalTime(0, 14, 13),
		review: {
			status: 'open',
			openCount: 2,
			reviewerIds: ['anna', 'rule-no-eta'],
			tail: 'summary looked right',
		},
	},
	{
		id: 'mock-session-ticket-48219',
		request: 'Summarize ticket #48219 for the Slack handoff',
		createdAt: atLocalTime(1, 9, 40),
		review: {
			status: 'approved',
			openCount: 0,
			reviewerIds: ['you'],
			tail: 'summary looked right',
		},
	},
	{
		id: 'mock-session-outage-reply',
		request: 'Draft a reply to the customer about the outage',
		createdAt: atLocalTime(4, 14, 1),
		review: {
			status: 'not-reviewed',
			openCount: 0,
			reviewerIds: [],
			tail: 'not opened yet',
		},
	},
	{
		id: 'mock-session-escalation',
		request: 'Pull out the action items from the latest escalation',
		createdAt: atLocalTime(5, 16, 22),
		review: {
			status: 'approved',
			openCount: 0,
			reviewerIds: ['tester', 'anna'],
			tail: 'details were accurate',
		},
	},
	{
		id: 'mock-session-refund',
		request: 'Write a Slack update about the delayed refund',
		createdAt: atLocalTime(6, 11, 8),
		review: {
			status: 'approved',
			openCount: 0,
			reviewerIds: ['you', 'tester'],
			tail: 'tone looked right',
		},
	},
	{
		id: 'mock-session-renewal',
		request: 'Summarize the customer’s renewal question',
		createdAt: atLocalTime(8, 13, 36),
		review: {
			status: 'approved',
			openCount: 0,
			reviewerIds: ['anna'],
			tail: 'summary looked right',
		},
	},
	{
		id: 'mock-session-login',
		request: 'Explain the login failure for the support handoff',
		createdAt: atLocalTime(10, 10, 17),
		review: {
			status: 'approved',
			openCount: 0,
			reviewerIds: ['tester'],
			tail: 'summary looked right',
		},
	},
	{
		id: 'mock-session-incident',
		request: 'Turn these incident notes into a short handoff',
		createdAt: atLocalTime(12, 15, 54),
		review: {
			status: 'not-reviewed',
			openCount: 0,
			reviewerIds: [],
			tail: 'not opened yet',
		},
	},
];

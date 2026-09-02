import { createFinding, type Finding, type FindingSource } from '@/experiments/findings/findings';

export interface OutputsTabMockOutput {
	kind: 'slack' | 'email';
	nodeName: string;
	channel?: string;
	from?: string;
	to?: string;
	subject?: string;
	text: string;
}

export interface OutputsTabMockRun {
	mock: true;
	runId: string;
	label: string;
	executedAt: number;
	triggerSummary: string;
	outputs: OutputsTabMockOutput[];
	reviewedBy: string[];
	findings: Finding[];
	status: 'open' | 'approved' | 'not-reviewed';
}

export const OUTPUTS_TAB_MOCK_SUMMARY = {
	runs: 14,
	reviewed: 9,
	flaggedByRules: 2,
	open: 1,
};

const anna: FindingSource = { kind: 'human', name: 'Anna' };
const rule: FindingSource = { kind: 'n8n', name: 'Lose emoji' };

function finding(input: {
	source: FindingSource;
	reason: string;
	status?: Finding['status'];
	output: string;
	nodeName?: string;
	fieldName?: string;
}): Finding {
	return createFinding({
		source: input.source,
		body: { reason: input.reason },
		status: input.status,
		output: input.output,
		scope: input.fieldName
			? { kind: 'span', text: input.fieldName === 'due_date' ? '25 September' : input.fieldName }
			: { kind: 'whole' },
		cause: input.nodeName
			? {
					kind: 'node',
					nodeName: input.nodeName,
					fieldName: input.fieldName,
					certain: true,
				}
			: undefined,
	});
}

const todaySlack =
	'Invoice ready for Acme GmbH: €1,240.50, due 25 September. React with ✅ when paid.';
const todayEmail =
	'Invoice INV-2048 for Acme GmbH is ready. The total is €1,240.50 and payment is due 25 September.';

export const OUTPUTS_TAB_MOCK_RUNS: OutputsTabMockRun[] = [
	{
		mock: true,
		runId: 'mock-run-today',
		label: 'Today · 2:13 PM',
		executedAt: Date.UTC(2026, 8, 2, 14, 13),
		triggerSummary: 'Manual run',
		outputs: [
			{ kind: 'slack', nodeName: 'Slack', channel: 'invoice-notifications', text: todaySlack },
			{
				kind: 'email',
				nodeName: 'Gmail',
				from: 'billing@example.com',
				to: 'accounts@acme.example',
				subject: 'Invoice INV-2048 is ready',
				text: todayEmail,
			},
		],
		reviewedBy: ['anna', 'rule-lose-emoji'],
		status: 'open',
		findings: [
			finding({
				source: anna,
				reason: 'Date wrong — “the 25th is the reminder date, not the due date”',
				output: todaySlack,
				nodeName: 'Edit Fields',
				fieldName: 'due_date',
			}),
			finding({
				source: rule,
				reason: 'Asks for an emoji reaction',
				output: todaySlack,
				nodeName: 'Slack',
				fieldName: 'message',
			}),
			finding({
				source: anna,
				reason: 'Amount and company name are correct',
				status: 'accepted',
				output: todayEmail,
			}),
		],
	},
	{
		mock: true,
		runId: 'mock-run-yesterday',
		label: 'Yesterday · 9:40 AM',
		executedAt: Date.UTC(2026, 8, 1, 9, 40),
		triggerSummary: 'Manual run',
		outputs: [
			{
				kind: 'slack',
				nodeName: 'Slack',
				channel: 'invoice-notifications',
				text: 'Invoice ready for Northstar Ltd: €860.00, due 18 September.',
			},
			{
				kind: 'email',
				nodeName: 'Gmail',
				to: 'billing@northstar.example',
				subject: 'Invoice ready',
				text: 'Your invoice for €860.00 is ready and is due 18 September.',
			},
		],
		reviewedBy: ['you'],
		status: 'approved',
		findings: [],
	},
	{
		mock: true,
		runId: 'mock-run-aug29',
		label: 'Aug 29 · 2:01 PM',
		executedAt: Date.UTC(2026, 7, 29, 14, 1),
		triggerSummary: 'Manual run',
		outputs: [
			{
				kind: 'slack',
				nodeName: 'Slack',
				channel: 'invoice-notifications',
				text: 'Invoice ready for Morrow Studio: €2,105.25, due 12 September.',
			},
		],
		reviewedBy: [],
		status: 'not-reviewed',
		findings: [],
	},
	{
		mock: true,
		runId: 'mock-run-aug27',
		label: 'Aug 27 · 9:04 AM',
		executedAt: Date.UTC(2026, 7, 27, 9, 4),
		triggerSummary: 'Manual run',
		outputs: [
			{
				kind: 'slack',
				nodeName: 'Slack',
				channel: 'invoice-notifications',
				text: 'Invoice ready for Linden Labs: €495.00, due 4 September.',
			},
		],
		reviewedBy: ['anna'],
		status: 'approved',
		findings: [
			finding({
				source: anna,
				reason: 'The reminder is concise and accurate',
				status: 'accepted',
				output: 'Invoice ready for Linden Labs: €495.00, due 4 September.',
			}),
		],
	},
	{
		mock: true,
		runId: 'mock-run-aug22',
		label: 'Aug 22 · 4:51 PM',
		executedAt: Date.UTC(2026, 7, 22, 16, 51),
		triggerSummary: 'Manual run',
		outputs: [
			{
				kind: 'slack',
				nodeName: 'Slack',
				channel: 'invoice-notifications',
				text: 'Invoice ready for Bright Goods: €7,420.00, due 30 August.',
			},
		],
		reviewedBy: ['anna', 'rule-lose-emoji'],
		status: 'approved',
		findings: [
			finding({
				source: rule,
				reason: 'Rule · nothing flagged on this run',
				status: 'accepted',
				output: 'Invoice ready for Bright Goods: €7,420.00, due 30 August.',
			}),
		],
	},
];

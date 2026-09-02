/**
 * AI Trust prototype: who checks a workflow or an agent.
 *
 * Reviewers are a registry, not chat participants — the same list sits on the
 * preview stage (avatar stack), in the Sessions tab and in the workflow-level
 * Outputs tab. Humans, the built-in Tester, rules and template judges are one
 * type with a different kind; a finding's source is derived from it.
 */
import {
	FINDING_SOURCES,
	type FindingSource,
	type FindingSourceKind,
} from '@/experiments/findings/findings';

export type ReviewerKind = 'human' | 'tester' | 'rule' | 'template-judge' | 'user-agent';

export interface Reviewer {
	id: string;
	kind: ReviewerKind;
	name: string;
	/** "Carbon based organism", "Rule", "Template LLM", "Custom LLM" */
	subtitle: string;
	/** Not-added reviewers show "+ Add" and stay out of the avatar stack */
	added: boolean;
	/** Dashed ring marks an uncertain source: rules, template judges not yet added */
	dashed: boolean;
	/** Glyph in the avatar */
	initial: string;
	/** Solid avatars only; a CSS colour or var() */
	color?: string;
	/** Whether Manage may switch this reviewer off (humans cannot be) */
	canToggle: boolean;
	isYou?: boolean;
}

/** A rule drafted from repeated corrections, before it is enabled */
export interface RuleDraft {
	id: string;
	text: string;
	/** "from you and 2 others' corrections" */
	origin: string;
	/** Runs it would have flagged, when tested against the last 30 */
	wouldFlag: Array<{ runId: string; label: string }>;
	wouldFlagTotal: number;
	status: 'draft' | 'enabled';
}

/** The stakes dial and the registry agree on one seed per scope */
export const REVIEWER_CATALOGUE: Reviewer[] = [
	{
		id: 'you',
		kind: 'human',
		name: 'You',
		subtitle: 'Builder',
		added: true,
		dashed: false,
		initial: 'E',
		color: 'var(--color--success)',
		canToggle: false,
		isYou: true,
	},
	{
		id: 'tester',
		kind: 'tester',
		name: 'Tester agent',
		subtitle: 'Custom LLM',
		added: true,
		dashed: false,
		initial: 'T',
		color: '#3C8C69',
		canToggle: true,
	},
	{
		id: 'anna',
		kind: 'human',
		name: 'Anna Keller',
		subtitle: 'Carbon based organism',
		added: true,
		dashed: false,
		initial: 'A',
		color: '#4A7DAB',
		canToggle: false,
	},
	{
		id: 'rule-no-eta',
		kind: 'rule',
		name: 'No ETA promises',
		subtitle: 'Rule',
		added: true,
		dashed: true,
		initial: 'R',
		color: '#8E7CC3',
		canToggle: true,
	},
	{
		id: 'judge-toxicity',
		kind: 'template-judge',
		name: 'n8n toxicity check',
		subtitle: 'Template LLM',
		added: false,
		dashed: true,
		initial: 'J',
		canToggle: true,
	},
	{
		id: 'judge-accuracy',
		kind: 'template-judge',
		name: 'n8n accuracy check',
		subtitle: 'Template LLM',
		added: false,
		dashed: true,
		initial: 'J',
		canToggle: true,
	},
];

/** The workflow scope names its rule after the correction people keep making */
export const WORKFLOW_RULE_OVERRIDES: Partial<Record<string, Partial<Reviewer>>> = {
	'rule-no-eta': { id: 'rule-lose-emoji', name: 'Lose emoji' },
};

export const RULE_DRAFTS: RuleDraft[] = [
	{
		id: 'draft-emoji',
		text: "Slack messages don't ask for emoji reactions",
		origin: "from you and 2 others' corrections",
		wouldFlag: [
			{ runId: 'mock-run-today', label: 'Today · 2:13 PM' },
			{ runId: 'mock-run-aug27', label: 'Aug 27 · 9:04 AM' },
			{ runId: 'mock-run-aug22', label: 'Aug 22 · 4:51 PM' },
		],
		wouldFlagTotal: 4,
		status: 'draft',
	},
];

const REVIEWER_SOURCE_KIND: Record<ReviewerKind, FindingSourceKind> = {
	human: 'human',
	tester: 'tester',
	'user-agent': 'user-agent',
	rule: 'n8n',
	'template-judge': 'n8n',
};

/** A finding raised by this reviewer carries this source */
export function reviewerToFindingSource(reviewer: Reviewer): FindingSource {
	const kind = REVIEWER_SOURCE_KIND[reviewer.kind];
	if (kind === 'human' || kind === 'tester') {
		return { kind, name: reviewer.isYou ? FINDING_SOURCES.human.name : reviewer.name };
	}
	return { kind, name: reviewer.name };
}

/** Scope keys keep workflow and agent registries apart */
export function workflowScope(workflowId: string): string {
	return `workflow:${workflowId}`;
}

export function agentScope(agentId: string): string {
	return `agent:${agentId}`;
}

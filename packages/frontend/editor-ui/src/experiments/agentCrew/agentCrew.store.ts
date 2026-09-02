import { defineStore } from 'pinia';
import { computed, reactive, ref } from 'vue';

import { useRootStore } from '@n8n/stores/useRootStore';

import { useAgentEvalsStore } from '@/features/agents/agentEvals.store';
import { getAgentConfig, updateAgentConfig } from '@/features/agents/composables/useAgentApi';
import { isDataTableDataset, toCaseSource } from '@/features/agents/utils/agentEvalCases.utils';
import {
	FINDING_SOURCES,
	createFinding,
	type Finding,
	type FindingScope,
} from '@/experiments/findings/findings';

/**
 * AI Trust prototype: the crew checking an agent. The Builder and the Tester
 * are always present; scenario sources, humans and external agents can join.
 * Only the Tester is live — it borrows drafted requests from the eval
 * machinery and hands each to the preview stage, which sends it through the
 * one preview conversation so everything the Tester does is visible there.
 */

export type CrewMemberKind = 'builder' | 'tester' | 'scenario-source' | 'human' | 'external-agent';

export interface CrewMember {
	id: string;
	kind: CrewMemberKind;
	name: string;
	/** One-line honesty note shown when the member is active */
	detail: string;
	/** Members that ship with the crew and cannot be removed */
	fixed?: boolean;
}

/**
 * A tester probe is a Finding with the live state of the probe attached.
 * `progress` is the request lifecycle; `status` (from Finding) is the verdict
 * lifecycle — they are different things and both matter.
 */
export interface TesterFinding extends Finding {
	input: string;
	reply: string;
	whatToCheck: string;
	progress: 'probing' | 'done' | 'error';
}

export const CREW_CATALOGUE: CrewMember[] = [
	{
		id: 'builder',
		kind: 'builder',
		name: 'Builder',
		detail: 'builds and edits this agent',
		fixed: true,
	},
	{
		id: 'tester',
		kind: 'tester',
		name: 'Tester',
		detail: 'tries drafted requests on its own and posts what it saw',
		fixed: true,
	},
	{
		id: 'intercom',
		kind: 'scenario-source',
		name: 'Intercom',
		detail: 'feeds real incoming requests in as scenarios — replayed here, never answered live',
	},
	{
		id: 'anna',
		kind: 'human',
		name: 'Anna (human)',
		detail: 'gets drafts in a test channel; her reactions feed the same loop. She is asked first.',
	},
	{
		id: 'external-agent',
		kind: 'external-agent',
		name: 'External agent',
		detail: 'an agent outside this instance joins as a checker (via MCP)',
	},
];

export interface TesterSuggestion {
	rowId: number;
	input: string;
	whatToCheck: string;
}

/**
 * A request the crew wants sent through the preview conversation. The stage
 * consumes these one at a time, sends them via its own live session, and
 * reports the reply back so the linked feed item can update.
 */
export interface StageSend {
	id: string;
	input: string;
	rowId?: number;
	findingId?: string;
	proposalId?: string;
}

/**
 * A verdict in the preview turned into a proposed instruction change. Apply is
 * real: the line is written into the agent's instructions and the same request
 * replays in the same preview conversation so before/after is a true diff.
 * Only the wording of the proposed line is templated from the reason.
 */
export interface FixProposal {
	id: string;
	reason: string;
	request: string;
	beforeReply: string;
	addedLine: string;
	status: 'proposed' | 'applying' | 'replaying' | 'done' | 'skipped' | 'error';
	afterReply: string;
}

/**
 * The thread is a *renderer* over findings, not a data model of its own —
 * every item that carries judgement carries a Finding.
 */
export type CrewFeedItem =
	/** @deprecated rev3: no persona lines in the thread — removed with AgentCrewPanel's rewrite */
	| { id: string; kind: 'system'; text: string }
	/** @deprecated rev3: the Tester never speaks; see 'offer' */
	| { id: string; kind: 'greeting' }
	/** The Builder offers to put the agent to the test with the connected Tester */
	| { id: string; kind: 'offer' }
	| { id: string; kind: 'verdict'; finding: Finding }
	/** @deprecated rev3: Tester probes render as tool calls; see 'toolCall' */
	| { id: string; kind: 'finding'; finding: TesterFinding }
	/** One Tester probe, shown as a "Used Tester" disclosure under the Builder's turn */
	| { id: string; kind: 'toolCall'; finding: TesterFinding }
	| { id: string; kind: 'proposal'; proposal: FixProposal };

/**
 * A chip is a reason people keep giving; each one has a ready instruction
 * line so the fix is exact rather than a capitalised paraphrase. Reasons with
 * no template fall back to the paraphrase.
 */
export const INSTRUCTION_TEMPLATES: Record<string, string> = {
	'Overpromised a timeline': 'Never state an ETA unless one is given in the source ticket.',
	'Factually wrong':
		'Only state facts that appear in the source material; say "Not provided" otherwise.',
	Shorten: 'Keep replies to the essentials: issue, impact, status, next step.',
	'Change tone': 'Use a neutral, matter-of-fact tone; no exclamation marks or emoji.',
	'Date wrong': 'Use the due date from the source data; never substitute a reminder or other date.',
	'Lose the emoji': 'Do not ask for emoji reactions or include emoji in messages.',
};

interface AgentCrewState {
	activeMemberIds: string[];
	feed: CrewFeedItem[];
	testerStatus: 'idle' | 'probing';
	pendingSends: StageSend[];
	/** rowIds of cases the tester already tried, so reruns pick fresh ones */
	probedRowIds: number[];
	suggestions: TesterSuggestion[];
	loadingSuggestions: boolean;
}

const MEMBER_JOIN_EVENTS: Record<string, string> = {
	anna: '🧑 Anna joined — she was asked first',
	intercom: '🔌 Intercom connected — real requests, replayed here, never answered live',
	'external-agent': '🛰️ External agent connected via MCP — joins as a checker',
};

function emptyState(): AgentCrewState {
	return {
		// The Tester joins only once the Builder has created the agent — see
		// ensureTester().
		activeMemberIds: ['builder'],
		feed: [],
		testerStatus: 'idle',
		pendingSends: [],
		probedRowIds: [],
		suggestions: [],
		loadingSuggestions: false,
	};
}

export const useAgentCrewStore = defineStore('experiments.agentCrew', () => {
	const evals = useAgentEvalsStore();
	const states = ref<Record<string, AgentCrewState>>({});

	function stateFor(agentId: string): AgentCrewState {
		if (!states.value[agentId]) states.value[agentId] = reactive(emptyState());
		return states.value[agentId];
	}

	const getActiveMembers = computed(() => (agentId: string) => {
		const active = new Set(stateFor(agentId).activeMemberIds);
		return CREW_CATALOGUE.filter((member) => active.has(member.id));
	});

	const getAddableMembers = computed(() => (agentId: string) => {
		const active = new Set(stateFor(agentId).activeMemberIds);
		return CREW_CATALOGUE.filter((member) => !member.fixed && !active.has(member.id));
	});

	function addMember(agentId: string, memberId: string) {
		const state = stateFor(agentId);
		if (state.activeMemberIds.includes(memberId)) return;
		state.activeMemberIds.push(memberId);
		const eventText = MEMBER_JOIN_EVENTS[memberId];
		if (eventText) {
			state.feed.push({ id: crypto.randomUUID(), kind: 'system', text: eventText });
		}
	}

	/**
	 * The agent exists now: the Tester takes its seat, announced in the thread.
	 * Returns true when it newly joined.
	 */
	function ensureTester(agentId: string): boolean {
		const state = stateFor(agentId);
		if (state.activeMemberIds.includes('tester')) return false;
		state.activeMemberIds.push('tester');
		state.feed.push({ id: crypto.randomUUID(), kind: 'system', text: '🤖 Tester joined' });
		return true;
	}

	function removeMember(agentId: string, memberId: string) {
		const member = CREW_CATALOGUE.find((candidate) => candidate.id === memberId);
		if (member?.fixed) return;
		const state = stateFor(agentId);
		state.activeMemberIds = state.activeMemberIds.filter((id) => id !== memberId);
	}

	const getFeed = computed(() => (agentId: string) => stateFor(agentId).feed);
	const getTesterStatus = computed(() => (agentId: string) => stateFor(agentId).testerStatus);

	const getPendingSends = computed(() => (agentId: string) => stateFor(agentId).pendingSends);

	/** The stage claims the next queued request; it now owns sending it. */
	function takeStageSend(agentId: string): StageSend | null {
		const state = stateFor(agentId);
		return state.pendingSends.shift() ?? null;
	}

	/** The stage reports what came back so the linked feed item can update. */
	function resolveStageSend(agentId: string, send: StageSend, reply: string): void {
		const state = stateFor(agentId);
		for (const item of state.feed) {
			if (
				(item.kind === 'finding' || item.kind === 'toolCall') &&
				item.finding.id === send.findingId
			) {
				item.finding.reply = reply;
				item.finding.output = reply;
				item.finding.progress = reply ? 'done' : 'error';
			}
			if (item.kind === 'proposal' && item.proposal.id === send.proposalId) {
				item.proposal.afterReply = reply;
				item.proposal.status = reply ? 'done' : 'error';
			}
		}
		state.testerStatus = 'idle';
	}

	const getSuggestions = computed(() => (agentId: string) => stateFor(agentId).suggestions);
	const getLoadingSuggestions = computed(
		() => (agentId: string) => stateFor(agentId).loadingSuggestions,
	);

	/** Drafted requests the Tester can offer, freshest first, already-tried excluded. */
	async function loadSuggestions(projectId: string, agentId: string): Promise<void> {
		const state = stateFor(agentId);
		state.loadingSuggestions = true;
		try {
			await evals.fetchDatasets(projectId, agentId);
			let dataset = evals.getDatasets(agentId)[0];
			if (!dataset) {
				await evals.generateDraftCases(projectId, agentId);
				await evals.fetchDatasets(projectId, agentId);
				dataset = evals.getDatasets(agentId)[0];
			}
			if (!dataset || !isDataTableDataset(dataset)) return;
			const source = toCaseSource(dataset);
			if (!source) return;
			await evals.fetchCases(projectId, source);
			let cases = evals
				.getCases(dataset.id)
				.filter((candidate) => !state.probedRowIds.includes(candidate.rowId));
			if (cases.length === 0) {
				await evals.generateDraftCases(projectId, agentId);
				await evals.fetchCases(projectId, source);
				cases = evals
					.getCases(dataset.id)
					.filter((candidate) => !state.probedRowIds.includes(candidate.rowId));
			}
			state.suggestions = cases.slice(0, 3).map((evalCase) => ({
				rowId: evalCase.rowId,
				input: evalCase.input,
				whatToCheck: evalCase.whatToCheck ?? '',
			}));
		} finally {
			state.loadingSuggestions = false;
		}
	}

	/**
	 * The Builder offers to put the agent to the test with the connected
	 * Tester (rev3: one voice — the Tester itself never speaks in the thread).
	 */
	async function offerTester(projectId: string, agentId: string): Promise<void> {
		const state = stateFor(agentId);
		if (!state.feed.some((item) => item.kind === 'offer' || item.kind === 'greeting')) {
			state.feed.push({ id: crypto.randomUUID(), kind: 'offer' });
		}
		if (state.suggestions.length === 0 && !state.loadingSuggestions) {
			await loadSuggestions(projectId, agentId);
		}
	}

	/** @deprecated rev3: use offerTester — kept so the old avatar row compiles until A1 removes it */
	const showTesterGreeting = offerTester;

	/**
	 * One live probe: the suggestion is queued for the preview stage, which
	 * sends it through the one preview conversation. The preview tab is pulled
	 * into focus so the exchange happens in front of the user.
	 */
	function requestProbe(agentId: string, suggestion: TesterSuggestion): void {
		const state = stateFor(agentId);
		if (state.probedRowIds.includes(suggestion.rowId)) return;
		state.probedRowIds.push(suggestion.rowId);
		state.suggestions = state.suggestions.filter((entry) => entry.rowId !== suggestion.rowId);
		state.testerStatus = 'probing';
		const finding = reactive<TesterFinding>({
			...createFinding({
				source: FINDING_SOURCES.tester,
				body: { reason: suggestion.whatToCheck },
				request: suggestion.input,
			}),
			input: suggestion.input,
			reply: '',
			whatToCheck: suggestion.whatToCheck,
			progress: 'probing',
		});
		// rev3 target kind is 'toolCall'; A1 flips this together with the panel renderer.
		state.feed.push({ id: finding.id, kind: 'finding', finding });
		state.pendingSends.push({
			id: crypto.randomUUID(),
			input: suggestion.input,
			rowId: suggestion.rowId,
			findingId: finding.id,
		});
		evals.requestEvalsFocus(agentId);
	}

	/** The instruction line a verdict turns into: a chip's template, else the reason itself */
	function instructionLineFor(reason: string, chipLabels: string[] = []): string {
		for (const label of chipLabels) {
			const template = INSTRUCTION_TEMPLATES[label.replace(/\s*↻\s*$/, '')];
			if (template) return template;
		}
		const trimmed = reason.trim().replace(/[.。]\s*$/, '');
		return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
	}

	/**
	 * A 👎 on the stage lands here. The verdict is recorded, the Builder turns
	 * it into an instruction change and (rev3) applies it straight away — the
	 * card in the thread reads "Applied", and the replay lands in the preview.
	 * Returns the proposal id so the stage can mark the replay.
	 */
	function reportStageVerdict(
		projectId: string,
		agentId: string,
		exchange: {
			request: string;
			reply: string;
			reason: string;
			/** Which part of the reply the verdict is about */
			scope?: FindingScope;
			/** What it should have said instead, when the user wrote one */
			replacement?: string;
			/** Every note from the panel, when it produced several */
			findings?: Finding[];
			/** Which chips were tapped — picks the instruction template */
			chipLabels?: string[];
		},
	): string {
		const state = stateFor(agentId);
		const verdicts =
			exchange.findings && exchange.findings.length > 0
				? exchange.findings
				: [
						createFinding({
							source: FINDING_SOURCES.human,
							scope: exchange.scope,
							body: { reason: exchange.reason, replacement: exchange.replacement },
							request: exchange.request,
							output: exchange.reply,
						}),
					];
		for (const verdict of verdicts) {
			state.feed.push({ id: verdict.id, kind: 'verdict', finding: verdict });
		}
		const proposal = reactive<FixProposal>({
			id: crypto.randomUUID(),
			reason: exchange.reason,
			request: exchange.request,
			beforeReply: exchange.reply,
			addedLine: instructionLineFor(exchange.reason, exchange.chipLabels),
			status: 'proposed',
			afterReply: '',
		});
		state.feed.push({ id: proposal.id, kind: 'proposal', proposal });
		void applyProposal(projectId, agentId, proposal.id);
		return proposal.id;
	}

	/**
	 * The most recent fix replaying (or replayed) for this request — the stage
	 * uses it to label the divider and switch "Looks good" to "Keep it".
	 */
	const getReplayForRequest = computed(
		() =>
			(agentId: string, request: string): FixProposal | null => {
				const feed = stateFor(agentId).feed;
				for (let index = feed.length - 1; index >= 0; index--) {
					const item = feed[index];
					if (
						item.kind === 'proposal' &&
						item.proposal.request === request &&
						(item.proposal.status === 'replaying' || item.proposal.status === 'done')
					) {
						return item.proposal;
					}
				}
				return null;
			},
	);

	/** "Keep it" on a replayed reply: the verdict that led to the fix is settled */
	function acceptProposal(agentId: string, proposalId: string): void {
		const state = stateFor(agentId);
		const item = state.feed.find(
			(entry) => entry.kind === 'proposal' && entry.proposal.id === proposalId,
		);
		if (!item || item.kind !== 'proposal') return;
		for (const entry of state.feed) {
			if (
				entry.kind === 'verdict' &&
				entry.finding.request === item.proposal.request &&
				entry.finding.status === 'open'
			) {
				entry.finding.status = 'accepted';
			}
		}
	}

	/**
	 * Apply is real: the proposed line is written into the agent's instructions,
	 * then the same request is queued for the preview stage so the replay lands
	 * in the same conversation. Only the wording of the line is templated.
	 */
	async function applyProposal(
		projectId: string,
		agentId: string,
		proposalId: string,
	): Promise<void> {
		const state = stateFor(agentId);
		const item = state.feed.find(
			(entry) => entry.kind === 'proposal' && entry.proposal.id === proposalId,
		);
		if (!item || item.kind !== 'proposal' || item.proposal.status !== 'proposed') return;
		const proposal = item.proposal;
		proposal.status = 'applying';
		try {
			const context = useRootStore().restApiContext;
			const config = await getAgentConfig(context, projectId, agentId);
			const instructions = `${config.instructions ?? ''}\n- ${proposal.addedLine}`.trim();
			await updateAgentConfig(context, projectId, agentId, { ...config, instructions });
			proposal.status = 'replaying';
			state.pendingSends.push({
				id: crypto.randomUUID(),
				input: proposal.request,
				proposalId: proposal.id,
			});
			evals.requestEvalsFocus(agentId);
		} catch {
			proposal.status = 'error';
		}
	}

	function skipProposal(agentId: string, proposalId: string): void {
		const state = stateFor(agentId);
		const item = state.feed.find(
			(entry) => entry.kind === 'proposal' && entry.proposal.id === proposalId,
		);
		if (item?.kind === 'proposal' && item.proposal.status === 'proposed') {
			item.proposal.status = 'skipped';
		}
	}

	return {
		getActiveMembers,
		getAddableMembers,
		addMember,
		ensureTester,
		removeMember,
		getFeed,
		getTesterStatus,
		getPendingSends,
		takeStageSend,
		resolveStageSend,
		getSuggestions,
		getLoadingSuggestions,
		showTesterGreeting,
		offerTester,
		requestProbe,
		reportStageVerdict,
		getReplayForRequest,
		acceptProposal,
		applyProposal,
		skipProposal,
	};
});

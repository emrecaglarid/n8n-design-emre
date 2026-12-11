/**
 * GYM FAKE: design reference. The quality data that the backend does not have yet, kept in this browser:
 * the decision on each comparison, the goal of each example, the reactions of channel users, and the
 * settings of the automatic checks. Every value here is a backend ask (see the round 4 report).
 * Defaults come from `utils/qualitySample.ts`.
 */
import { defineStore } from 'pinia';
import { ref, watch } from 'vue';

import {
	SAMPLE_DECISIONS,
	SAMPLE_REACTIONS,
	SAMPLE_SOURCES,
	sampleGoalFor,
	type ComparisonDecision,
	type UserReaction,
} from '@/features/agents/utils/qualitySample';

export type AutoCheckTry = 'both' | 'newer' | 'cheaper';
export type AutoCheckWhen = 'newModel' | 'weekly';
export type AutoCheckChannel = 'inbox' | 'inboxSlack' | 'inboxEmail';
/** How Improve acts on what it finds: nothing, a suggestion, or a change within the project rules. */
export type ImproveMode = 'off' | 'suggest' | 'apply';
export type ExampleSource = 'n8n' | 'you';

export interface AutoCheckSettings {
	/** Follows `mode`: false only when Improve is off. */
	enabled: boolean;
	mode: ImproveMode;
	/** People who hear about it besides the agent's owner. GYM FAKE: names, not user ids. */
	people: string[];
	tryWhat: AutoCheckTry;
	when: AutoCheckWhen;
	channel: AutoCheckChannel;
}

const DEFAULT_SETTINGS: AutoCheckSettings = {
	enabled: true,
	mode: 'suggest',
	people: [],
	tryWhat: 'both',
	when: 'newModel',
	channel: 'inbox',
};

interface LocalState {
	decisions: Record<string, ComparisonDecision>;
	goals: Record<string, string>;
	reactions: Record<string, UserReaction>;
	settings: AutoCheckSettings;
	sources: Record<string, ExampleSource>;
}

const STORAGE_KEY = 'N8N_AGENT_QUALITY_PROTOTYPE';

function read(): Partial<LocalState> {
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		return raw ? (JSON.parse(raw) as Partial<LocalState>) : {};
	} catch {
		return {};
	}
}

export const useAgentQualityLocalStore = defineStore('agentQualityLocal', () => {
	const saved = read();
	const decisions = ref<Record<string, ComparisonDecision>>({
		...SAMPLE_DECISIONS,
		...saved.decisions,
	});
	const goals = ref<Record<string, string>>({ ...saved.goals });
	const reactions = ref<Record<string, UserReaction>>({ ...SAMPLE_REACTIONS, ...saved.reactions });
	const settings = ref<AutoCheckSettings>({
		...DEFAULT_SETTINGS,
		// A setting saved before modes existed was only on or off.
		...(saved.settings?.enabled === false ? { mode: 'off' as const } : {}),
		...saved.settings,
	});
	// GYM FAKE: who added each example. The backend does not record it yet.
	const sources = ref<Record<string, ExampleSource>>({ ...SAMPLE_SOURCES, ...saved.sources });

	watch(
		() => settings.value.mode,
		(mode) => {
			settings.value.enabled = mode !== 'off';
		},
		{ immediate: true },
	);

	watch(
		[decisions, goals, reactions, settings, sources],
		() => {
			try {
				localStorage.setItem(
					STORAGE_KEY,
					JSON.stringify({
						decisions: decisions.value,
						goals: goals.value,
						reactions: reactions.value,
						settings: settings.value,
						sources: sources.value,
					}),
				);
			} catch {
				// A private window can refuse storage. The page still works for this visit.
			}
		},
		{ deep: true },
	);

	function decisionFor(comparisonId: string): ComparisonDecision {
		return decisions.value[comparisonId] ?? 'undecided';
	}

	function decide(comparisonId: string, decision: ComparisonDecision) {
		decisions.value = { ...decisions.value, [comparisonId]: decision };
	}

	/** The goal the builder wrote, or the one written for them from the first message. */
	function goalFor(threadId: string, firstMessage: string): string {
		return goals.value[threadId] ?? sampleGoalFor(firstMessage);
	}

	function setGoal(threadId: string, goal: string) {
		goals.value = { ...goals.value, [threadId]: goal };
	}

	function reactionFor(threadId: string): UserReaction | undefined {
		return reactions.value[threadId];
	}

	/** An example that n8n added reads "Picked by n8n" until the builder marks it themselves. */
	function sourceFor(threadId: string): ExampleSource {
		return sources.value[threadId] ?? 'you';
	}

	function markedByYou(threadId: string) {
		sources.value = { ...sources.value, [threadId]: 'you' };
	}

	return {
		decisions,
		sourceFor,
		markedByYou,
		settings,
		decisionFor,
		decide,
		goalFor,
		setGoal,
		reactionFor,
	};
});

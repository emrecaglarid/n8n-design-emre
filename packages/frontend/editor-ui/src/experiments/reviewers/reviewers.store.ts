import { defineStore } from 'pinia';
import { computed, ref } from 'vue';

import {
	REVIEWER_CATALOGUE,
	RULE_DRAFTS,
	WORKFLOW_RULE_OVERRIDES,
	type Reviewer,
	type RuleDraft,
} from './reviewers';

const STORAGE_KEY = 'N8N_EXPERIMENT_REVIEWERS';

interface PersistedState {
	/** scopeKey → reviewer id → added */
	added: Record<string, Record<string, boolean>>;
	/** rule draft id → status */
	rules: Record<string, RuleDraft['status']>;
}

function load(): PersistedState {
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		const parsed: unknown = raw ? JSON.parse(raw) : null;
		if (parsed && typeof parsed === 'object') {
			const state = parsed as Partial<PersistedState>;
			return { added: state.added ?? {}, rules: state.rules ?? {} };
		}
	} catch {
		// fall through to a clean state
	}
	return { added: {}, rules: {} };
}

/**
 * One registry per scope (`workflow:<id>` | `agent:<id>`), seeded from the
 * catalogue the first time a scope is read. Only the added flags and rule
 * statuses persist; names and kinds come from the catalogue.
 */
export const useReviewersStore = defineStore('experiments.reviewers', () => {
	const persisted = ref<PersistedState>(load());

	function persist() {
		try {
			localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted.value));
		} catch {
			// Storage unavailable — the registry just resets on reload.
		}
	}

	function seedFor(scopeKey: string): Reviewer[] {
		const isWorkflow = scopeKey.startsWith('workflow:');
		return REVIEWER_CATALOGUE.map((reviewer) => {
			const override = isWorkflow ? WORKFLOW_RULE_OVERRIDES[reviewer.id] : undefined;
			return override ? { ...reviewer, ...override } : { ...reviewer };
		});
	}

	const getReviewers = computed(() => (scopeKey: string): Reviewer[] => {
		const flags = persisted.value.added[scopeKey] ?? {};
		return seedFor(scopeKey).map((reviewer) => {
			const added = flags[reviewer.id] ?? reviewer.added;
			// A template judge stops being a guess once someone added it.
			const dashed = reviewer.kind === 'rule' || (reviewer.kind === 'template-judge' && !added);
			return { ...reviewer, added, dashed };
		});
	});

	/** Stack order: humans and built-ins first, guesses last */
	const getActiveReviewers = computed(
		() =>
			(scopeKey: string): Reviewer[] =>
				getReviewers.value(scopeKey).filter((reviewer) => reviewer.added),
	);

	const getReviewer = computed(
		() =>
			(scopeKey: string, id: string): Reviewer | undefined =>
				getReviewers.value(scopeKey).find((reviewer) => reviewer.id === id),
	);

	function setAdded(scopeKey: string, id: string, added: boolean) {
		persisted.value.added = {
			...persisted.value.added,
			[scopeKey]: { ...(persisted.value.added[scopeKey] ?? {}), [id]: added },
		};
		persist();
	}

	function addReviewer(scopeKey: string, id: string) {
		setAdded(scopeKey, id, true);
	}

	function removeReviewer(scopeKey: string, id: string) {
		const reviewer = getReviewer.value(scopeKey, id);
		if (!reviewer?.canToggle) return;
		setAdded(scopeKey, id, false);
	}

	function toggleReviewer(scopeKey: string, id: string) {
		const reviewer = getReviewer.value(scopeKey, id);
		if (!reviewer) return;
		if (reviewer.added) removeReviewer(scopeKey, id);
		else addReviewer(scopeKey, id);
	}

	/**
	 * Mock: how many other reviewers said something like this. Drives the
	 * "You and N others gave similar feedback" ladder after a save.
	 */
	function similarFeedbackCount(reason: string): number {
		const text = reason.toLowerCase();
		if (/date|emoji|eta|timeline/.test(text)) return 2;
		if (/amount|company|tone|short/.test(text)) return 1;
		return 0;
	}

	const draftRules = computed<RuleDraft[]>(() =>
		RULE_DRAFTS.map((rule) => ({
			...rule,
			status: persisted.value.rules[rule.id] ?? rule.status,
		})),
	);

	const getDraftRule = computed(
		() =>
			(id: string): RuleDraft | undefined =>
				draftRules.value.find((rule) => rule.id === id),
	);

	/** "Enable observation": the rule starts watching and joins the registry */
	function enableRule(scopeKey: string, id: string) {
		persisted.value.rules = { ...persisted.value.rules, [id]: 'enabled' };
		persist();
		// The workflow's rule row in the registry is the enabled draft.
		const ruleReviewer = getReviewers.value(scopeKey).find((reviewer) => reviewer.kind === 'rule');
		if (ruleReviewer) addReviewer(scopeKey, ruleReviewer.id);
	}

	function discardRule(id: string) {
		persisted.value.rules = { ...persisted.value.rules, [id]: 'draft' };
		persist();
	}

	return {
		getReviewers,
		getActiveReviewers,
		getReviewer,
		addReviewer,
		removeReviewer,
		toggleReviewer,
		similarFeedbackCount,
		draftRules,
		getDraftRule,
		enableRule,
		discardRule,
	};
});

import { defineStore } from 'pinia';
import { computed, ref } from 'vue';

import type { ProvenanceHighlight } from './verdictPanel.types';

export interface NodeTraceBadge {
	/** Pill text ("due_date") for a traced node, or the rank as text for a guess */
	label: string;
	rank?: number;
	certain: boolean;
}

/**
 * AI Trust prototype: which canvas nodes the reject panel is pointing at right
 * now. Keyed by node name because that is what the run data and the panel
 * speak; the canvas badge reads its own node's name.
 */
export const useNodeTraceStore = defineStore('experiments.nodeTrace', () => {
	const badges = ref<Record<string, NodeTraceBadge>>({});

	const hasBadges = computed(() => Object.keys(badges.value).length > 0);

	function set(next: Record<string, NodeTraceBadge>) {
		badges.value = { ...next };
	}

	function setFromHighlights(nodes: ProvenanceHighlight[]) {
		const next: Record<string, NodeTraceBadge> = {};
		for (const node of nodes) {
			next[node.nodeName] = { label: node.label, rank: node.rank, certain: node.certain };
		}
		badges.value = next;
	}

	function clear() {
		badges.value = {};
	}

	return { badges, hasBadges, set, setFromHighlights, clear };
});

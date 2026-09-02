import { useStorage } from '@n8n/composables/useStorage';
import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';

import { useSimulatedOutputPreviewStore } from '@/experiments/simulatedOutputPreview/simulatedOutputPreview.store';

import type { DestinationCatalogue, PreviewDestination } from './surfaceDial';

const STORAGE_KEY = 'N8N_EXPERIMENT_DESTINATIONS';

interface PersistedDestinations {
	byNode: Record<string, PreviewDestination>;
	askForFeedback: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null;
}

function isPreviewDestination(value: unknown): value is PreviewDestination {
	if (!isRecord(value) || typeof value.kind !== 'string') return false;
	if (value.kind === 'preview') return true;
	if (value.kind === 'live') return typeof value.channel === 'string';
	return (
		value.kind === 'test' &&
		typeof value.channel === 'string' &&
		(value.private === undefined || typeof value.private === 'boolean') &&
		(value.dm === undefined || typeof value.dm === 'boolean')
	);
}

function load(raw: string | null): PersistedDestinations {
	try {
		const parsed: unknown = raw ? JSON.parse(raw) : null;
		if (!isRecord(parsed)) return { byNode: {}, askForFeedback: true };

		const byNode: Record<string, PreviewDestination> = {};
		if (isRecord(parsed.byNode)) {
			for (const [nodeName, destination] of Object.entries(parsed.byNode)) {
				if (isPreviewDestination(destination)) byNode[nodeName] = destination;
			}
		}

		return {
			byNode,
			askForFeedback: typeof parsed.askForFeedback === 'boolean' ? parsed.askForFeedback : true,
		};
	} catch {
		return { byNode: {}, askForFeedback: true };
	}
}

export const useDestinationsStore = defineStore('experiments.destinations', () => {
	const storage = useStorage(STORAGE_KEY);
	const initial = load(storage.value);
	const byNode = ref<Record<string, PreviewDestination>>(initial.byNode);
	const askForFeedback = ref(initial.askForFeedback);
	const pendingLive = ref<{ nodeName: string; channel: string } | null>(null);
	const catalogue: DestinationCatalogue = {
		test: [
			{ channel: 'you', dm: true, private: true, recommended: true },
			{ channel: 'invoice-wf-test' },
		],
		live: [{ channel: 'client-updates', locked: true }],
	};

	const outputPreviewStore = useSimulatedOutputPreviewStore();
	const openFindingsCount = computed(
		() =>
			outputPreviewStore.records
				.flatMap((record) => record.findings ?? [])
				.filter((finding) => finding.status === 'open').length,
	);

	function getDestination(nodeName: string): PreviewDestination {
		return byNode.value[nodeName] ?? { kind: 'preview' };
	}

	function setDestination(nodeName: string, destination: PreviewDestination) {
		byNode.value = { ...byNode.value, [nodeName]: destination };
	}

	watch(
		[byNode, askForFeedback],
		() => {
			storage.value = JSON.stringify({
				byNode: byNode.value,
				askForFeedback: askForFeedback.value,
			});
		},
		{ deep: true },
	);

	return {
		byNode,
		getDestination,
		setDestination,
		askForFeedback,
		catalogue,
		pendingLive,
		openFindingsCount,
	};
});

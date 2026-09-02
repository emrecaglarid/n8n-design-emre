<script setup lang="ts">
import { computed, ref, watch } from 'vue';

import { useCanvasOperations } from '@/app/composables/useCanvasOperations';
import { GOOGLE_GMAIL_NODE_TYPE } from '@/app/constants/nodeTypes';
import { useFocusPanelStore } from '@/app/stores/focusPanel.store';
import { useReviewersStore } from '@/experiments/reviewers/reviewers.store';
import {
	useSimulatedOutputPreviewStore,
	type SimulatedPreview,
} from '@/experiments/simulatedOutputPreview/simulatedOutputPreview.store';

import VerdictPanel from './VerdictPanel.vue';
import { useWorkflowVerdictProvenance } from './useWorkflowVerdictProvenance';
import type {
	VerdictPanelLadder,
	VerdictPanelOutput,
	VerdictPanelSave,
} from './verdictPanel.types';

/**
 * AI Trust prototype: the workflow host of the reject panel. Sits beside the
 * live canvas as a flex sibling so the canvas shrinks rather than being
 * covered — the trace has to be able to point at nodes while the panel is up.
 */
const store = useSimulatedOutputPreviewStore();
const focusPanelStore = useFocusPanelStore();
const reviewersStore = useReviewersStore();
const canvasOperations = useCanvasOperations();
const provenance = useWorkflowVerdictProvenance();

const isOpen = computed(() => store.outputsView === 'dock');

function toOutput(preview: SimulatedPreview): VerdictPanelOutput {
	const isSlack = preview.kind === 'slack';
	return {
		id: preview.id,
		title: isSlack ? 'Slack' : preview.nodeType === GOOGLE_GMAIL_NODE_TYPE ? 'Gmail' : 'Email',
		kind: isSlack ? 'slack' : 'email',
		nodeType: preview.nodeType,
		text: (isSlack ? preview.messageText : preview.body) ?? '',
		meta: isSlack
			? { channel: preview.channel }
			: { to: preview.to, from: preview.from, subject: preview.subject },
		anchor: { kind: 'node', nodeName: preview.nodeName },
	};
}

/**
 * Snapshotted when the dock opens: saving removes the preview from the deck,
 * and the Saved state has to keep showing what was judged.
 */
const outputs = ref<VerdictPanelOutput[]>([]);
const activeId = ref('');
const lastReason = ref('');

watch(
	() => store.dockPreviewId,
	(id) => {
		if (!id) return;
		const anchor =
			store.previews.find((preview) => preview.id === id) ??
			store.records.find((record) => record.id === id);
		if (!anchor) return;
		const runMates = anchor.runId
			? store.previews.filter((preview) => preview.runId === anchor.runId)
			: [];
		const set = runMates.some((preview) => preview.id === id) ? runMates : [anchor, ...runMates];
		outputs.value = set.map(toOutput);
		activeId.value = id;
		lastReason.value = '';
	},
	{ immediate: true },
);

// The dock and the focus panel compete for the same edge; only one shows.
watch(isOpen, (open) => {
	if (open) focusPanelStore.closeFocusPanel();
});

const ladder = computed<VerdictPanelLadder>(() => ({
	similarCount: reviewersStore.similarFeedbackCount(lastReason.value),
	canTryPastRuns: true,
}));

function onSave(details: VerdictPanelSave) {
	// "Mostly fine" is still a thumbs-down on the card, but the record keeps the
	// distinction so one flagged field doesn't read as a rejected output.
	store.dismissPreview(details.outputId, 'down', {
		reason: details.reason,
		correction: details.correction,
		outputVerdict: details.verdict,
		findings: details.findings,
	});
	lastReason.value = details.reason;
	store.dockPhase = 'saved';
}

function onCancel() {
	provenance.onHighlight?.(null);
	store.closeDock();
}

function onFixNode(nodeName: string) {
	canvasOperations.setNodeActiveByName(nodeName, 'other');
}

function onTryOnPastRuns() {
	provenance.onHighlight?.(null);
	store.openList({ kind: 'rule', ruleId: 'draft-emoji' });
}

function onAddNote() {
	store.dockPhase = 'editing';
}
</script>

<template>
	<aside
		v-if="isOpen && outputs.length > 0"
		:class="$style.dock"
		data-test-id="workflow-verdict-dock"
	>
		<VerdictPanel
			:outputs="outputs"
			:active-id="activeId"
			:phase="store.dockPhase"
			:provenance="provenance"
			:ladder="ladder"
			@update:active-id="activeId = $event"
			@save="onSave"
			@cancel="onCancel"
			@fix-node="onFixNode"
			@try-on-past-runs="onTryOnPastRuns"
			@add-note="onAddNote"
		/>
	</aside>
</template>

<style lang="scss" module>
.dock {
	flex-shrink: 0;
	width: var(--verdict-dock--width, 420px);
	height: 100%;
	border-left: var(--border);
	background: var(--color--background--light-2);
	overflow: hidden;
}
</style>

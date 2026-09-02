<script setup lang="ts">
import {
	N8nButton,
	N8nDialog,
	N8nDialogFooter,
	N8nDialogHeader,
	N8nDialogTitle,
} from '@n8n/design-system';
import { computed } from 'vue';

import { useSimulatedOutputPreviewStore } from '@/experiments/simulatedOutputPreview/simulatedOutputPreview.store';

import { useDestinationsStore } from './destinations.store';
import type { PreviewDestination } from './surfaceDial';

defineProps<{ modelValue: PreviewDestination }>();

const emit = defineEmits<{
	'update:modelValue': [value: PreviewDestination];
}>();

const store = useDestinationsStore();
const outputPreviewStore = useSimulatedOutputPreviewStore();

const channel = computed(() => store.pendingLive?.channel ?? '');
const findingLabel = computed(
	() =>
		`${store.openFindingsCount} open ${store.openFindingsCount === 1 ? 'finding' : 'findings'} on this workflow`,
);

function close() {
	store.pendingLive = null;
}

function reviewFirst() {
	outputPreviewStore.openList();
	close();
}

function switchDestination() {
	const pending = store.pendingLive;
	if (!pending) return;
	const destination: PreviewDestination = { kind: 'live', channel: pending.channel };
	emit('update:modelValue', destination);
	if (pending.nodeName) store.setDestination(pending.nodeName, destination);
	close();
}
</script>

<template>
	<N8nDialog :open="true" size="small" @update:open="!$event && close()">
		<N8nDialogHeader>
			<N8nDialogTitle>Switching to #{{ channel }}</N8nDialogTitle>
		</N8nDialogHeader>

		<p :class="$style.body">
			If this is a production channel, consider reviewing open findings first.
		</p>

		<div :class="$style.findingsRow">
			<span>{{ findingLabel }}</span>
			<N8nButton variant="ghost" size="small" @click="reviewFirst">Review first</N8nButton>
		</div>

		<N8nDialogFooter :class="$style.footer">
			<N8nButton variant="outline" @click="close">Cancel</N8nButton>
			<N8nButton @click="switchDestination">Switch</N8nButton>
		</N8nDialogFooter>
	</N8nDialog>
</template>

<style lang="scss" module>
.body {
	margin: var(--spacing--sm) 0;
	color: var(--text-color--subtle);
	font-size: var(--font-size--sm);
}

.findingsRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--spacing--sm);
	padding: var(--spacing--xs) var(--spacing--sm);
	border: var(--border);
	border-radius: var(--radius--md);
	color: var(--text-color);
	font-size: var(--font-size--xs);
}

.footer {
	display: flex;
	justify-content: flex-end;
	gap: var(--spacing--2xs);
}
</style>

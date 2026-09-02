<script setup lang="ts">
import { computed } from 'vue';
import { N8nAiActivityStep, N8nIcon } from '@n8n/design-system';

import type { TesterFinding } from './agentCrew.store';

/**
 * AI Trust prototype: one Tester run, shown the way n8n shows any tool call —
 * a muted, collapsible "Used Tester" row under the Builder's turn. The Tester
 * never speaks; the exchange itself lands in the preview conversation.
 */
const props = defineProps<{
	finding: TesterFinding;
}>();

const MAX_LABEL_INPUT = 48;

const label = computed(() => {
	const input = props.finding.input.trim();
	const shown =
		input.length > MAX_LABEL_INPUT ? `${input.slice(0, MAX_LABEL_INPUT).trimEnd()}…` : input;
	return `Used Tester — “${shown}”`;
});

const loading = computed(() => props.finding.progress === 'probing');
const error = computed(() =>
	props.finding.progress === 'error' ? 'No reply came back' : undefined,
);
</script>

<template>
	<div :class="$style.row" data-testid="agent-crew-tool-call">
		<N8nIcon icon="wrench" size="small" :class="$style.icon" />
		<N8nAiActivityStep :label="label" :loading="loading" :error="error" wrap-content>
			<dl :class="$style.details">
				<dt :class="$style.term">Input sent</dt>
				<dd :class="$style.value">{{ finding.input }}</dd>
				<dt :class="$style.term">Reply</dt>
				<dd :class="$style.value">{{ finding.reply || 'Waiting…' }}</dd>
				<dt :class="$style.term">What to check</dt>
				<dd :class="$style.value">{{ finding.whatToCheck }}</dd>
			</dl>
		</N8nAiActivityStep>
	</div>
</template>

<style lang="scss" module>
.row {
	display: flex;
	align-items: flex-start;
	gap: var(--spacing--3xs);
	min-width: 0;
}

/* Lines up with the step button's small label */
.icon {
	flex-shrink: 0;
	margin-top: var(--spacing--4xs);
	color: var(--color--text--tint-1);
}

.details {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--4xs);
	margin: 0;
	font-size: var(--font-size--2xs);
	color: var(--color--text--tint-1);
	line-height: var(--line-height--lg);
}

.term {
	font-weight: var(--font-weight--bold);
}

.value {
	margin: 0 0 var(--spacing--3xs);
	overflow-wrap: anywhere;
	white-space: pre-wrap;

	&:last-child {
		margin-bottom: 0;
	}
}
</style>

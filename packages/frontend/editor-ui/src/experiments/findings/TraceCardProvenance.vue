<script setup lang="ts">
import { computed, ref } from 'vue';
import { N8nButton } from '@n8n/design-system';

import type { ProvenanceTrace } from './verdictPanel.types';

/**
 * AI Trust prototype, localization = provenance (F-C.1). The run data either
 * carried the selected value through a node — then the node is the fix and no
 * instruction change is offered — or nothing carried it, so the model wrote it.
 * Both are stated as facts, because both are.
 */
const props = defineProps<{
	trace: ProvenanceTrace;
	span: string;
}>();

const emit = defineEmits<{
	'fix-node': [nodeName: string];
	'save-only': [];
	note: [text: string];
}>();

const improvement = ref('');

const passedThrough = computed(() =>
	props.trace.result.kind === 'passed-through' ? props.trace.result : null,
);
const generated = computed(() => props.trace.result.kind === 'generated');

const nodeName = computed(() => props.trace.field?.nodeName ?? passedThrough.value?.nodeName ?? '');
const title = computed(() => {
	if (generated.value) return 'Written by the model';
	const field = props.trace.field?.fieldName;
	return field ? `${nodeName.value} › ${field}` : nodeName.value;
});

function onInput() {
	emit('note', improvement.value);
}
</script>

<template>
	<div v-if="passedThrough || generated" :class="$style.card" data-test-id="trace-card-provenance">
		<div :class="$style.title">{{ title }}</div>
		<code v-if="trace.field?.expression" :class="$style.expression"
			>set to {{ trace.field.expression }}</code
		>
		<p :class="$style.sentence">
			<template v-if="passedThrough">
				The run produced “{{ span }}” here. This was passed through, not written.
			</template>
			<template v-else>
				No step in this run carries “{{ span }}”. The model wrote it, so the instructions are the
				lever.
			</template>
		</p>
		<input
			v-model="improvement"
			:class="$style.input"
			type="text"
			placeholder="How can this be improved?"
			data-test-id="trace-card-improvement"
			@input="onInput"
		/>
		<div :class="$style.actions">
			<N8nButton
				v-if="passedThrough"
				size="small"
				icon="wrench"
				label="Fix the node"
				data-test-id="trace-card-fix-node"
				@click="emit('fix-node', nodeName)"
			/>
			<button
				:class="$style.textButton"
				type="button"
				data-test-id="trace-card-save-only"
				@click="emit('save-only')"
			>
				Save feedback only
			</button>
		</div>
	</div>
	<div
		v-else-if="trace.result.kind === 'unknown'"
		:class="[$style.card, $style.cardMuted]"
		data-test-id="trace-card-provenance"
	>
		<p :class="$style.sentence">Nothing in this run to trace it against.</p>
	</div>
</template>

<style lang="scss" module>
.card {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--3xs);
	padding: var(--spacing--2xs) var(--spacing--xs);
	border: 1px solid var(--color--primary);
	border-radius: var(--radius);
	background: var(--color--background--light-3, #fff);
}

.cardMuted {
	border-color: var(--color--foreground);
}

.title {
	font-size: var(--font-size--2xs);
	font-weight: var(--font-weight--bold);
	color: var(--color--text);
}

.expression {
	align-self: flex-start;
	padding: 1px var(--spacing--3xs);
	border-radius: var(--radius--sm);
	background: var(--color--background);
	font-family: var(--font-family--monospace);
	font-size: var(--font-size--3xs);
	color: var(--color--text);
}

.sentence {
	margin: 0;
	font-size: var(--font-size--2xs);
	color: var(--color--text);
	text-wrap: pretty;
}

.input {
	border: 1px solid var(--color--foreground);
	border-radius: var(--radius);
	padding: var(--spacing--3xs) var(--spacing--2xs);
	font-family: var(--font-family);
	font-size: var(--font-size--2xs);
	color: var(--color--text);
	background: transparent;

	&::placeholder {
		color: var(--color--text--tint-1);
	}
}

.actions {
	display: flex;
	align-items: center;
	gap: var(--spacing--xs);
	margin-top: var(--spacing--4xs);
}

.textButton {
	background: transparent;
	border: none;
	padding: 0;
	font-size: var(--font-size--2xs);
	color: var(--color--text--tint-1);
	cursor: pointer;

	&:hover {
		color: var(--color--text);
	}
}
</style>

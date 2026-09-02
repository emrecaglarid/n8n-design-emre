<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { N8nButton, N8nIcon, N8nOption, N8nSelect } from '@n8n/design-system';

import type { ProvenanceTrace } from './verdictPanel.types';

/**
 * AI Trust prototype, localization = ranked (F-C.2) — the brief as written.
 * Nothing is asserted: the steps that could be involved are listed most likely
 * first and the user confirms one. Dashed border because every row is a guess.
 */
const props = defineProps<{
	trace: ProvenanceTrace;
	span: string;
}>();

const emit = defineEmits<{
	confirm: [candidate: { nodeName: string; fieldName?: string }];
}>();

interface Row {
	key: string;
	nodeName: string;
	fieldName?: string;
	label: string;
}

const rows = computed<Row[]>(() =>
	(props.trace.candidates ?? []).map((candidate) => ({
		key: `${candidate.nodeName}::${candidate.fieldName ?? ''}`,
		nodeName: candidate.nodeName,
		fieldName: candidate.fieldName,
		label: `${candidate.nodeName} › ${candidate.fieldName ?? 'output'}`,
	})),
);

/** Each row starts on its own candidate; the select lets the user swap it. */
const picks = ref<string[]>([]);
const confirmedKey = ref<string | null>(null);

watch(
	rows,
	(next) => {
		picks.value = next.map((row) => row.key);
		confirmedKey.value = null;
	},
	{ immediate: true },
);

function rowFor(key: string): Row | undefined {
	return rows.value.find((row) => row.key === key);
}

function onConfirm(index: number) {
	const row = rowFor(picks.value[index]);
	if (!row) return;
	confirmedKey.value = row.key;
	emit('confirm', { nodeName: row.nodeName, fieldName: row.fieldName });
}
</script>

<template>
	<div v-if="rows.length > 0" :class="$style.card" data-test-id="trace-card-ranked">
		<p :class="$style.lead">Following nodes could be involved to produce this phrase:</p>
		<div v-for="(row, index) in rows" :key="row.key" :class="$style.row">
			<span :class="$style.rank">{{ index + 1 }}</span>
			<N8nSelect
				v-model="picks[index]"
				size="small"
				:class="$style.select"
				:data-test-id="`trace-card-ranked-select-${index}`"
			>
				<N8nOption
					v-for="option in rows"
					:key="option.key"
					:value="option.key"
					:label="option.label"
				/>
			</N8nSelect>
			<N8nButton
				v-if="confirmedKey !== picks[index]"
				size="small"
				variant="subtle"
				label="This one"
				:data-test-id="`trace-card-ranked-confirm-${index}`"
				@click="onConfirm(index)"
			/>
			<span v-else :class="$style.confirmed"><N8nIcon icon="check" size="small" /> Cause</span>
		</div>
	</div>
	<div v-else :class="[$style.card, $style.cardMuted]" data-test-id="trace-card-ranked">
		<p :class="$style.lead">Nothing in this run to rank against.</p>
	</div>
</template>

<style lang="scss" module>
.card {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--3xs);
	padding: var(--spacing--2xs) var(--spacing--xs);
	border: 1px dashed var(--color--primary);
	border-radius: var(--radius);
	background: var(--color--background--light-3, #fff);
}

.cardMuted {
	border-color: var(--color--foreground);
}

.lead {
	margin: 0;
	font-size: var(--font-size--2xs);
	color: var(--color--text);
}

.row {
	display: flex;
	align-items: center;
	gap: var(--spacing--2xs);
}

/* ① ② — a guess wears its rank, so two rows never read as two facts */
.rank {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	flex-shrink: 0;
	width: 18px;
	height: 18px;
	border: 1px dashed var(--color--primary);
	border-radius: 50%;
	font-size: var(--font-size--3xs);
	font-weight: var(--font-weight--bold);
	color: var(--color--primary);
}

.select {
	flex-grow: 1;
	min-width: 0;
}

.confirmed {
	display: inline-flex;
	align-items: center;
	gap: 2px;
	flex-shrink: 0;
	font-size: var(--font-size--3xs);
	font-weight: var(--font-weight--bold);
	color: var(--color--primary);
}
</style>

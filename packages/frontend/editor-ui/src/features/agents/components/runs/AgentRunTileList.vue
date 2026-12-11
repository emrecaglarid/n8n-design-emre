<script setup lang="ts" generic="T extends SettlingRow">
/**
 * The rows of a comparison. A row that ended the same folds closed after a short pause and
 * reappears at the end of the list, so the rows that differ end up on top.
 */
import { computed, toRef } from 'vue';

import { useSameRowsLast, type SettlingRow } from './useSameRowsLast';

const props = defineProps<{ rows: T[] }>();

defineSlots<{ default: (props: { row: T }) => unknown }>();

const { order, folding } = useSameRowsLast(toRef(props, 'rows'));

const ordered = computed(() =>
	order.value
		.map((id) => props.rows.find((row) => row.id === id))
		.filter((row): row is T => row !== undefined),
);
</script>

<template>
	<div :class="$style.list">
		<div
			v-for="row in ordered"
			:key="row.id"
			:class="[$style.row, { [$style.folded]: folding[row.id] }]"
			:data-row-id="row.id"
		>
			<div :class="$style.rowInner">
				<slot :row="row" />
			</div>
		</div>
	</div>
</template>

<style module lang="scss">
.list {
	display: grid;
}

// Each row carries its own gap, so a folded row takes its gap with it.
.row {
	display: grid;
	grid-template-rows: 1fr;
	padding-bottom: var(--spacing--xs);
	transition:
		grid-template-rows calc(var(--duration--snappy) * 1.6) var(--easing--ease-in-out),
		padding-bottom calc(var(--duration--snappy) * 1.6) var(--easing--ease-in-out),
		opacity calc(var(--duration--snappy) * 1.2) ease;

	&:last-child {
		padding-bottom: 0;
	}
}

.rowInner {
	min-height: 0;
	overflow: hidden;
}

.folded {
	grid-template-rows: 0fr;
	padding-bottom: 0;
	opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
	.row {
		transition: opacity var(--duration--snappy) ease;
	}
}
</style>

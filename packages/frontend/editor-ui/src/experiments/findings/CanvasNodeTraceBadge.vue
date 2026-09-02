<script setup lang="ts">
import { computed } from 'vue';

import { useCanvasNode } from '@/features/workflows/canvas/composables/useCanvasNode';

import { useNodeTraceStore } from './nodeTrace.store';

/**
 * AI Trust prototype: the canvas end of a trace. A traced node wears the field
 * name as an orange pill; a ranked guess wears its number and a dashed outline,
 * so a fact and a guess never look alike on the canvas either.
 */
const { name } = useCanvasNode();
const store = useNodeTraceStore();

const badge = computed(() => store.badges[name.value] ?? null);
</script>

<template>
	<div v-if="badge" :class="$style.root">
		<span v-if="badge.certain" :class="$style.pill" data-test-id="canvas-node-trace-pill">{{
			badge.label
		}}</span>
		<template v-else>
			<span :class="$style.outline" />
			<span :class="$style.rank" data-test-id="canvas-node-trace-rank">{{
				badge.rank ?? badge.label
			}}</span>
		</template>
	</div>
</template>

<style lang="scss" module>
/* Zero-size anchor so the pill/outline position against the node, not the badge */
.root {
	position: absolute;
	inset: 0;
	pointer-events: none;
}

.pill {
	position: absolute;
	top: -26px;
	left: 50%;
	transform: translateX(-50%);
	padding: 2px var(--spacing--2xs);
	border-radius: 999px;
	background: var(--color--primary);
	color: #fff;
	font-size: var(--font-size--3xs);
	font-weight: var(--font-weight--bold);
	font-family: var(--font-family--monospace);
	white-space: nowrap;
	pointer-events: none;
	z-index: 2;
}

.outline {
	position: absolute;
	inset: -5px;
	border: 2px dashed var(--color--primary);
	border-radius: calc(var(--radius--lg) + 4px);
	pointer-events: none;
}

.rank {
	position: absolute;
	top: -12px;
	left: -12px;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 22px;
	height: 22px;
	border: 2px dashed var(--color--primary);
	border-radius: 50%;
	background: var(--color--background--light-3, #fff);
	color: var(--color--primary);
	font-size: var(--font-size--3xs);
	font-weight: var(--font-weight--bold);
	pointer-events: none;
	z-index: 2;
}
</style>

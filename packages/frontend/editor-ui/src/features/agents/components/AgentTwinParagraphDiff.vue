<script setup lang="ts">
/**
 * One side of a paragraph diff. `before` shows removed paragraphs on a soft
 * red block, `after` shows added paragraphs on a soft green block. A gap
 * stands for unchanged paragraphs that are left out.
 */
import { computed } from 'vue';

import { partsForSide, type ParagraphDiffPart } from '../utils/twinWordDiff';

const props = defineProps<{
	parts: ParagraphDiffPart[];
	side: 'before' | 'after';
}>();

const visibleParts = computed(() => partsForSide(props.parts, props.side));
</script>

<template>
	<div :class="$style.blocks">
		<template v-for="(part, index) in visibleParts" :key="index">
			<p v-if="part.type === 'gap'" :class="[$style.block, $style.gap]" data-diff="gap">…</p>
			<p v-else :class="[$style.block, $style[part.type]]" :data-diff="part.type">
				{{ part.text }}
			</p>
		</template>
	</div>
</template>

<style lang="scss" module>
.blocks {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--2xs);
}

.block {
	margin: 0;
	font-size: var(--font-size--sm);
	line-height: var(--line-height--xl);
	white-space: pre-wrap;
	overflow-wrap: anywhere;
}

// The marked blocks bleed into the box padding, so their text stays on the
// same edge as the unchanged paragraphs.
.added,
.removed {
	margin-inline: calc(var(--spacing--3xs) * -1);
	padding: var(--spacing--4xs) var(--spacing--3xs);
	border-radius: var(--radius--xs);
}

.added {
	background-color: var(--background--success);
}

.removed {
	background-color: var(--background--danger);
}

.gap {
	color: var(--text-color--subtle);
}
</style>

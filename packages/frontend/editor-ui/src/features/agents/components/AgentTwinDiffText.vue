<script setup lang="ts">
/**
 * Plain text with word changes marked. `after` marks added words in green;
 * `before` marks removed words in red with a strike.
 */
import { computed } from 'vue';

import { partsForSide, type WordDiffPart } from '../utils/twinWordDiff';

const props = defineProps<{
	parts: WordDiffPart[];
	side: 'before' | 'after';
}>();

const visibleParts = computed(() => partsForSide(props.parts, props.side));
</script>

<template>
	<p :class="$style.text">
		<template v-for="(part, index) in visibleParts" :key="index">
			<ins v-if="part.type === 'added'" :class="$style.added" data-diff="added">{{
				part.text
			}}</ins>
			<del v-else-if="part.type === 'removed'" :class="$style.removed" data-diff="removed">{{
				part.text
			}}</del>
			<span v-else>{{ part.text }}</span>
		</template>
	</p>
</template>

<style lang="scss" module>
.text {
	margin: 0;
	font-size: var(--font-size--sm);
	line-height: var(--line-height--xl);
	white-space: pre-wrap;
	overflow-wrap: anywhere;
}

.added {
	border-radius: var(--radius--4xs);
	background-color: var(--background--success);
	color: inherit;
	text-decoration: none;
}

.removed {
	border-radius: var(--radius--4xs);
	background-color: var(--background--danger);
	color: inherit;
	text-decoration: line-through;
	text-decoration-color: var(--text-color--danger);
}
</style>

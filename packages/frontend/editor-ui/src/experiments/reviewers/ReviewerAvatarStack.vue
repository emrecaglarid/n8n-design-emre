<script setup lang="ts">
import { computed } from 'vue';

import ReviewerAvatar from './ReviewerAvatar.vue';
import { useReviewersStore } from './reviewers.store';

/**
 * Overlapping avatars for a scope's active reviewers, "+N" for the rest.
 * Pinned top-right of a preview surface, or inline in a list row (`ids`).
 */
const props = withDefaults(
	defineProps<{
		scopeKey: string;
		/** Render only these reviewers (list rows); defaults to every active one */
		ids?: string[];
		max?: number;
		size?: 'xsmall' | 'small';
		theme?: 'light' | 'dark';
		/** Count reviewers that exist but were not added in the "+N" */
		countUnadded?: boolean;
		interactive?: boolean;
	}>(),
	{ ids: undefined, max: 4, size: 'small', theme: 'light', countUnadded: true, interactive: false },
);

const emit = defineEmits<{ click: [] }>();

const store = useReviewersStore();

const reviewers = computed(() => {
	const all = store.getReviewers(props.scopeKey);
	if (props.ids) {
		const wanted = new Set(props.ids);
		return all.filter((reviewer) => wanted.has(reviewer.id));
	}
	return all.filter((reviewer) => reviewer.added);
});

const shown = computed(() => reviewers.value.slice(0, props.max));

const overflow = computed(() => {
	const hidden = reviewers.value.length - shown.value.length;
	if (props.ids || !props.countUnadded) return hidden;
	const unadded = store.getReviewers(props.scopeKey).filter((reviewer) => !reviewer.added).length;
	return hidden + unadded;
});
</script>

<template>
	<component
		:is="interactive ? 'button' : 'span'"
		:class="[$style.stack, $style[theme], { [$style.interactive]: interactive }]"
		:type="interactive ? 'button' : undefined"
		data-testid="reviewer-avatar-stack"
		@click="interactive && emit('click')"
	>
		<ReviewerAvatar
			v-for="reviewer in shown"
			:key="reviewer.id"
			:reviewer="reviewer"
			:size="size"
			:theme="theme"
			ring
			:class="$style.item"
		/>
		<span v-if="overflow > 0" :class="[$style.more, $style[size]]">+{{ overflow }}</span>
	</component>
</template>

<style lang="scss" module>
.stack {
	display: inline-flex;
	align-items: center;
	padding: 0;
	border: none;
	background: transparent;
	color: inherit;
	font: inherit;
}

.interactive {
	cursor: pointer;
	border-radius: var(--radius--pill, 999px);

	&:hover .item {
		translate: 0 -1px;
	}
}

.item {
	transition: translate 120ms ease;

	&:not(:first-child) {
		margin-left: calc(-1 * var(--spacing--2xs));
	}
}

.more {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	margin-left: calc(-1 * var(--spacing--2xs));
	border-radius: 50%;
	background: var(--color--foreground--shade-1);
	color: var(--color--text);
	font-weight: var(--font-weight--bold);
	box-shadow: 0 0 0 2px var(--color--background--light-2);
	box-sizing: border-box;

	&.small {
		width: 28px;
		height: 28px;
		font-size: 11px;
	}

	&.xsmall {
		width: 20px;
		height: 20px;
		font-size: 9px;
	}
}

.dark .more {
	background: rgba(255, 255, 255, 0.22);
	color: #fff;
	box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.85);
}
</style>

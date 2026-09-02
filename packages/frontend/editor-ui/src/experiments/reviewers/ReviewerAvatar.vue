<script setup lang="ts">
import { computed } from 'vue';

import type { Reviewer } from './reviewers';

/**
 * One reviewer as a circle. Solid fill for humans and built-ins; a dashed
 * ring with no fill for sources we are not sure about (rules, template
 * judges not yet added). The distinction is the whole point — the two must
 * never read the same.
 */
const props = withDefaults(
	defineProps<{
		reviewer: Reviewer;
		size?: 'xsmall' | 'small' | 'medium';
		/** On the dark preview stage the separating ring is white, not the surface */
		theme?: 'light' | 'dark';
		/** Overlapping stacks draw a ring in the surface colour between avatars */
		ring?: boolean;
	}>(),
	{ size: 'small', theme: 'light', ring: false },
);

const style = computed(() =>
	props.reviewer.dashed
		? { borderColor: props.reviewer.color ?? 'var(--color--text--tint-1)' }
		: { backgroundColor: props.reviewer.color ?? 'var(--color--text--tint-1)' },
);
</script>

<template>
	<span
		:class="[
			$style.avatar,
			$style[size],
			$style[theme],
			{ [$style.dashed]: reviewer.dashed, [$style.ring]: ring },
		]"
		:style="style"
		:title="`${reviewer.name} · ${reviewer.subtitle}`"
		:data-testid="`reviewer-avatar-${reviewer.id}`"
	>
		{{ reviewer.initial }}
	</span>
</template>

<style lang="scss" module>
.avatar {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	flex-shrink: 0;
	border-radius: 50%;
	color: #fff;
	font-weight: var(--font-weight--bold);
	line-height: 1;
	box-sizing: border-box;
	user-select: none;
}

.xsmall {
	width: 20px;
	height: 20px;
	font-size: 9px;
}

.small {
	width: 28px;
	height: 28px;
	font-size: 12px;
}

.medium {
	width: 32px;
	height: 32px;
	font-size: 13px;
}

.dashed {
	background: transparent;
	border: 1.5px dashed currentColor;
	color: var(--color--text--tint-1);

	&.light {
		background: var(--color--background--light-2);
	}
}

.dashed[style*='border-color'] {
	color: inherit;
}

.ring {
	box-shadow: 0 0 0 2px var(--color--background--light-2);

	&.dark {
		box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.85);
	}
}
</style>

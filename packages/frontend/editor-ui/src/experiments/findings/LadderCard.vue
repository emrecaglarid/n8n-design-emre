<script setup lang="ts">
import { N8nButton } from '@n8n/design-system';

import ReviewerAvatar from '@/experiments/reviewers/ReviewerAvatar.vue';
import { REVIEWER_CATALOGUE } from '@/experiments/reviewers/reviewers';

import type { VerdictPanelLadder } from './verdictPanel.types';

/**
 * AI Trust prototype (F-B.4): after a save, the offer to turn one correction
 * into a rule. Shown only when the host says others gave similar feedback, so
 * the step up the ladder is grounded in something rather than asked every time.
 */
defineProps<{
	ladder: VerdictPanelLadder;
}>();

const emit = defineEmits<{
	'try-on-past-runs': [];
}>();

// Pure catalogue data, not the registry store: the panel must not own a scope.
const you = REVIEWER_CATALOGUE.find((reviewer) => reviewer.isYou) ?? REVIEWER_CATALOGUE[0];
</script>

<template>
	<div :class="$style.card" data-test-id="ladder-card">
		<ReviewerAvatar :reviewer="you" size="small" />
		<div :class="$style.text">
			<span :class="$style.question">Watch for this from now on?</span>
			<span :class="$style.social">
				You and {{ ladder.similarCount }} {{ ladder.similarCount === 1 ? 'other' : 'others' }}
				gave similar feedback
			</span>
		</div>
		<N8nButton
			v-if="ladder.canTryPastRuns"
			size="small"
			variant="outline"
			label="Try it on past runs"
			data-test-id="ladder-card-try"
			@click="emit('try-on-past-runs')"
		/>
	</div>
</template>

<style lang="scss" module>
.card {
	display: flex;
	align-items: center;
	gap: var(--spacing--2xs);
	padding: var(--spacing--2xs) var(--spacing--xs);
	border: var(--border);
	border-radius: var(--radius);
	background: var(--color--background--light-3, #fff);
}

.text {
	display: flex;
	flex-direction: column;
	flex-grow: 1;
	min-width: 0;
	gap: 1px;
}

.question {
	font-size: var(--font-size--2xs);
	font-weight: var(--font-weight--bold);
	color: var(--color--text);
}

.social {
	font-size: var(--font-size--3xs);
	color: var(--color--text--tint-1);
}
</style>

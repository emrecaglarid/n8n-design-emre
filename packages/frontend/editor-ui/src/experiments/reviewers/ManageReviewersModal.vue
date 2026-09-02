<script setup lang="ts">
import { computed } from 'vue';
import {
	N8nButton,
	N8nDialog,
	N8nDialogDescription,
	N8nDialogFooter,
	N8nDialogHeader,
	N8nDialogTitle,
	N8nSwitch,
} from '@n8n/design-system';

import ReviewerAvatar from './ReviewerAvatar.vue';
import type { Reviewer } from './reviewers';
import { useReviewersStore } from './reviewers.store';

const props = withDefaults(defineProps<{ scopeKey: string; title?: string; open: boolean }>(), {
	title: 'Who checks this workflow',
});

const emit = defineEmits<{ 'update:open': [open: boolean] }>();

const store = useReviewersStore();
const reviewers = computed(() => store.getReviewers(props.scopeKey));
const nextTemplateJudge = computed(() =>
	reviewers.value.find((reviewer) => reviewer.kind === 'template-judge' && !reviewer.added),
);

function reviewerSubtitle(reviewer: Reviewer): string {
	if (reviewer.kind === 'tester') return 'AI Tester / n8n Team';
	if (reviewer.kind === 'rule') return 'Rule / Added by Emre';
	if (reviewer.kind === 'human') return 'Carbon based organism';
	return reviewer.subtitle;
}

function addReviewer() {
	if (nextTemplateJudge.value) store.addReviewer(props.scopeKey, nextTemplateJudge.value.id);
}
</script>

<template>
	<N8nDialog :open="open" size="medium" @update:open="emit('update:open', $event)">
		<N8nDialogHeader>
			<N8nDialogTitle>{{ title }}</N8nDialogTitle>
			<N8nDialogDescription>
				Everyone here leaves findings on runs. They can't edit the workflow.
			</N8nDialogDescription>
		</N8nDialogHeader>

		<ul :class="$style.rows">
			<li v-for="reviewer in reviewers" :key="reviewer.id" :class="$style.row">
				<ReviewerAvatar :reviewer="reviewer" size="medium" />
				<span :class="$style.details">
					<span :class="$style.name">{{ reviewer.name }}</span>
					<span :class="$style.subtitle">{{ reviewerSubtitle(reviewer) }}</span>
				</span>
				<N8nSwitch
					v-if="reviewer.canToggle"
					:model-value="reviewer.added"
					size="small"
					:data-testid="`manage-reviewer-${reviewer.id}`"
					@update:model-value="store.toggleReviewer(scopeKey, reviewer.id)"
				/>
			</li>
		</ul>

		<N8nDialogFooter>
			<N8nButton
				variant="outline"
				:disabled="!nextTemplateJudge"
				data-testid="add-reviewer"
				@click="addReviewer"
			>
				Add reviewer
			</N8nButton>
		</N8nDialogFooter>
	</N8nDialog>
</template>

<style lang="scss" module>
.rows {
	list-style: none;
	margin: var(--spacing--sm) 0 0;
	padding: 0;
}

.row {
	display: flex;
	align-items: center;
	gap: var(--spacing--xs);
	padding: var(--spacing--xs) 0;
	border-bottom: var(--border);

	&:last-child {
		border-bottom: none;
	}
}

.details {
	display: flex;
	flex: 1;
	min-width: 0;
	flex-direction: column;
	gap: var(--spacing--4xs);
}

.name {
	font-size: var(--font-size--sm);
	font-weight: var(--font-weight--bold);
	color: var(--color--text);
}

.subtitle {
	font-size: var(--font-size--2xs);
	color: var(--color--text--tint-1);
}
</style>

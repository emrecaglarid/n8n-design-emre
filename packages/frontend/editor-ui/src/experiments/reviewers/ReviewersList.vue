<script setup lang="ts">
import { computed } from 'vue';
import { N8nButton } from '@n8n/design-system';

import ReviewerAvatar from './ReviewerAvatar.vue';
import { useReviewersStore } from './reviewers.store';

/**
 * The registry as a box: avatar · name · subtitle, "+ Add" on rows not yet
 * added, "Manage" in the footer. One component for the stage popover, the
 * Sessions tab and the workflow Outputs tab.
 */
const props = withDefaults(
	defineProps<{
		scopeKey: string;
		heading?: string;
		showManage?: boolean;
		/** Popover use: no outer border, tighter padding */
		embedded?: boolean;
	}>(),
	{ heading: 'Reviewers', showManage: true, embedded: false },
);

const emit = defineEmits<{ manage: []; add: [id: string] }>();

const store = useReviewersStore();
const reviewers = computed(() => store.getReviewers(props.scopeKey));

function onAdd(id: string) {
	store.addReviewer(props.scopeKey, id);
	emit('add', id);
}
</script>

<template>
	<section :class="[$style.box, { [$style.embedded]: embedded }]" data-testid="reviewers-list">
		<h3 :class="$style.heading">{{ heading }}</h3>
		<ul :class="$style.rows">
			<li
				v-for="reviewer in reviewers"
				:key="reviewer.id"
				:class="[$style.row, { [$style.unadded]: !reviewer.added }]"
				:data-testid="`reviewer-row-${reviewer.id}`"
			>
				<ReviewerAvatar :reviewer="reviewer" size="medium" />
				<span :class="$style.text">
					<span :class="$style.name">{{ reviewer.name }}</span>
					<span :class="$style.subtitle">{{ reviewer.subtitle }}</span>
				</span>
				<button
					v-if="!reviewer.added"
					type="button"
					:class="$style.add"
					:data-testid="`reviewer-add-${reviewer.id}`"
					@click="onAdd(reviewer.id)"
				>
					+ Add
				</button>
			</li>
		</ul>
		<footer v-if="showManage" :class="$style.footer">
			<N8nButton
				variant="outline"
				size="small"
				label="Manage"
				data-testid="reviewers-manage"
				@click="emit('manage')"
			/>
		</footer>
	</section>
</template>

<style lang="scss" module>
.box {
	display: flex;
	flex-direction: column;
	padding: var(--spacing--sm) var(--spacing--sm) var(--spacing--xs);
	background: var(--color--background--light-2);
	border: var(--border);
	border-radius: var(--radius--lg);
}

.embedded {
	border: none;
	padding: var(--spacing--xs) var(--spacing--2xs) var(--spacing--2xs);
}

.heading {
	margin: 0 0 var(--spacing--2xs);
	padding: 0 var(--spacing--2xs);
	font-size: var(--font-size--3xs);
	font-weight: var(--font-weight--bold);
	letter-spacing: 0.04em;
	text-transform: uppercase;
	color: var(--color--text--tint-1);
}

.rows {
	list-style: none;
	margin: 0;
	padding: 0;
	display: flex;
	flex-direction: column;
}

.row {
	display: flex;
	align-items: center;
	gap: var(--spacing--xs);
	padding: var(--spacing--xs) var(--spacing--2xs);
	border-bottom: var(--border);

	&:last-child {
		border-bottom: none;
	}
}

.unadded .name,
.unadded .subtitle {
	color: var(--color--text--tint-1);
}

.text {
	display: flex;
	flex-direction: column;
	gap: 1px;
	min-width: 0;
	flex: 1;
}

.name {
	font-size: var(--font-size--2xs);
	font-weight: var(--font-weight--bold);
	color: var(--color--text--shade-1);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.subtitle {
	font-size: var(--font-size--3xs);
	color: var(--color--text--tint-1);
}

.add {
	flex-shrink: 0;
	padding: var(--spacing--4xs) var(--spacing--2xs);
	border: none;
	border-radius: var(--radius);
	background: transparent;
	color: var(--color--primary);
	font-size: var(--font-size--3xs);
	font-weight: var(--font-weight--bold);
	cursor: pointer;

	&:hover {
		background: var(--color--primary--tint-3);
	}
}

.footer {
	display: flex;
	justify-content: flex-end;
	padding: var(--spacing--xs) var(--spacing--2xs) 0;
	border-top: var(--border);
	margin-top: var(--spacing--3xs);
}
</style>

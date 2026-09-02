<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { N8nOption, N8nSelect } from '@n8n/design-system';

import { convertToDisplayDate } from '@/app/utils/formatters/dateFormatter';
import { useAgentSessionsStore } from '@/features/agents/agentSessions.store';
import { AGENT_SESSION_DETAIL_VIEW } from '@/features/agents/constants';
import ReviewerAvatarStack from '@/experiments/reviewers/ReviewerAvatarStack.vue';
import ReviewersList from '@/experiments/reviewers/ReviewersList.vue';
import { agentScope } from '@/experiments/reviewers/reviewers';

import {
	MOCK_SESSION_ROWS,
	reviewFor,
	type SessionReview,
	type SessionReviewStatus,
} from './sessionReviews.mock';

const props = defineProps<{
	projectId: string;
	agentId: string;
}>();

type SortOrder = 'newest' | 'oldest';

interface SessionRow {
	id: string;
	threadId?: string;
	request: string;
	createdAt: string;
	review: SessionReview;
}

const router = useRouter();
const sessionsStore = useAgentSessionsStore();
const sortOrder = ref<SortOrder>('newest');
const scopeKey = computed(() => agentScope(props.agentId));

const rows = computed<SessionRow[]>(() => {
	const source: SessionRow[] =
		sessionsStore.threads.length > 0
			? sessionsStore.threads.map((thread) => ({
					id: thread.id,
					threadId: thread.id,
					request: thread.firstMessage ?? thread.title ?? 'Untitled session',
					createdAt: thread.createdAt,
					review: reviewFor(thread.id),
				}))
			: MOCK_SESSION_ROWS;

	return [...source].sort((left, right) => {
		const difference = new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime();
		return sortOrder.value === 'newest' ? difference : -difference;
	});
});

const summary = computed(() => {
	const approved = rows.value.filter((row) => row.review.status === 'approved').length;
	const ruleNotes = rows.value.filter((row) =>
		row.review.reviewerIds.includes('rule-no-eta'),
	).length;
	const open = rows.value.filter((row) => row.review.status === 'open').length;
	return `${rows.value.length} sessions · ${approved} reviewed · ${ruleNotes} rule note · ${open} open`;
});

function setSortOrder(value: unknown) {
	if (value === 'newest' || value === 'oldest') sortOrder.value = value;
}

function formatDateTime(value: string): string {
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return '';

	const today = new Date();
	const day = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
	const todayDay = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
	const daysAgo = Math.round((todayDay - day) / 86_400_000);
	const dateLabel =
		daysAgo === 0 ? 'Today' : daysAgo === 1 ? 'Yesterday' : convertToDisplayDate(date).date;
	const timeLabel = new Intl.DateTimeFormat('en-US', {
		hour: 'numeric',
		minute: '2-digit',
	}).format(date);
	return `${dateLabel} · ${timeLabel}`;
}

function statusLabel(status: SessionReviewStatus, openCount: number): string {
	if (status === 'open') return `${openCount} open`;
	if (status === 'approved') return 'Approved';
	return 'Not reviewed';
}

function openSession(row: SessionRow) {
	if (!row.threadId) return;
	void router.push({
		name: AGENT_SESSION_DETAIL_VIEW,
		params: {
			projectId: props.projectId,
			agentId: props.agentId,
			threadId: row.threadId,
		},
	});
}

function openManageReviewers() {
	// TODO: Mount ManageReviewersModal when the shared reviewer package provides it.
}
</script>

<template>
	<div :class="$style.layout" data-testid="agent-sessions-overview">
		<section :class="$style.sessions">
			<header :class="$style.header">
				<div>
					<h2 :class="$style.heading">SESSIONS</h2>
					<p :class="$style.summary">{{ summary }}</p>
				</div>
				<N8nSelect
					:model-value="sortOrder"
					size="small"
					aria-label="Sort sessions"
					:class="$style.sort"
					@update:model-value="setSortOrder"
				>
					<N8nOption label="Newest first" value="newest" />
					<N8nOption label="Oldest first" value="oldest" />
				</N8nSelect>
			</header>

			<div :class="$style.rows">
				<button
					v-for="row in rows"
					:key="row.id"
					type="button"
					:disabled="!row.threadId"
					:class="[$style.row, { [$style.openRow]: row.review.status === 'open' }]"
					:data-testid="`agent-session-row-${row.id}`"
					@click="openSession(row)"
				>
					<span :class="$style.time">{{ formatDateTime(row.createdAt) }}</span>
					<span :class="$style.description">
						<span :class="$style.request">“{{ row.request }}”</span>
						<span :class="$style.tail">→ {{ row.review.tail }}</span>
					</span>
					<ReviewerAvatarStack
						:scope-key="scopeKey"
						:ids="row.review.reviewerIds"
						size="xsmall"
						:count-unadded="false"
						:class="$style.reviewers"
					/>
					<span :class="[$style.status, $style[row.review.status]]">
						{{ statusLabel(row.review.status, row.review.openCount) }}
					</span>
				</button>
			</div>
		</section>

		<aside :class="$style.reviewersColumn">
			<ReviewersList :scope-key="scopeKey" show-manage @manage="openManageReviewers" />
		</aside>
	</div>
</template>

<style lang="scss" module>
.layout {
	display: grid;
	grid-template-columns: minmax(0, 1fr) 18rem;
	gap: var(--spacing--lg);
	align-items: start;
	width: 100%;
}

.sessions {
	min-width: 0;
}

.header {
	display: flex;
	align-items: flex-end;
	justify-content: space-between;
	gap: var(--spacing--sm);
	margin-bottom: var(--spacing--xs);
}

.heading {
	margin: 0 0 var(--spacing--4xs);
	font-size: var(--font-size--3xs);
	font-weight: var(--font-weight--bold);
	letter-spacing: 0.04em;
	color: var(--text-color--subtle);
}

.summary {
	margin: 0;
	font-size: var(--font-size--2xs);
	color: var(--text-color--subtle);
}

.sort {
	flex: 0 0 8.5rem;
}

.rows {
	display: flex;
	flex-direction: column;
	border-top: var(--border);
}

.row {
	display: grid;
	grid-template-columns: 7.5rem minmax(0, 1fr) 4.5rem 5.5rem;
	align-items: center;
	gap: var(--spacing--xs);
	width: 100%;
	padding: var(--spacing--sm) var(--spacing--xs);
	border: none;
	border-bottom: var(--border);
	background: transparent;
	color: var(--text-color);
	font: inherit;
	text-align: left;

	&:not(:disabled) {
		cursor: pointer;
	}

	&:not(:disabled):hover {
		background: var(--background--hover);
	}

	&:disabled {
		cursor: default;
	}
}

.openRow {
	background: color-mix(in srgb, var(--background--warning) 48%, transparent);
}

.time {
	font-size: var(--font-size--3xs);
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
	color: var(--text-color--subtle);
}

.description {
	display: flex;
	align-items: baseline;
	gap: var(--spacing--2xs);
	min-width: 0;
	font-size: var(--font-size--2xs);
}

.request {
	flex: 1 1 55%;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.tail {
	flex: 0 1 auto;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	color: var(--text-color--subtle);
	white-space: nowrap;
}

.reviewers {
	justify-self: start;
}

.status {
	justify-self: end;
	font-size: var(--font-size--3xs);
	font-weight: var(--font-weight--bold);
	white-space: nowrap;
}

.open {
	color: var(--text-color--danger);
}

.approved {
	color: var(--text-color--success);
}

.not-reviewed {
	color: var(--text-color--subtle);
	font-weight: var(--font-weight--regular);
}

.reviewersColumn {
	width: 18rem;
}
</style>

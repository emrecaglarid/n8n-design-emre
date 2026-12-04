<script setup lang="ts">
/**
 * One replayed session as a short chat: the user's message, then the reply
 * before and after the improvement. The full session opens in a side pane, so
 * this block stays small.
 */
import { computed, ref } from 'vue';
import type { AgentTwinReportRow } from '@n8n/api-types';
import { N8nBadge, N8nButton, N8nHeading, N8nIcon, N8nMarkdown, N8nText } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';

import { diffWords } from '../utils/twinWordDiff';
import {
	TWIN_OUTCOME_BADGE_VARIANTS,
	TWIN_OUTCOME_STATUS_KEYS,
	twinRowOutcome,
} from '../utils/twinOutcome';
import AgentTwinCompareBlock, { type TwinCompareMode } from './AgentTwinCompareBlock.vue';
import AgentTwinDiffText from './AgentTwinDiffText.vue';

const props = defineProps<{
	row: AgentTwinReportRow;
}>();

const emit = defineEmits<{
	showSession: [threadId: string];
	next: [];
}>();

const i18n = useI18n();
// Kept across sessions, so stepping through them keeps the chosen view.
const mode = ref<TwinCompareMode>('changes');

const outcome = computed(() => twinRowOutcome(props.row));
const parts = computed(() => diffWords(props.row.recordedReply, props.row.twinReply));
</script>

<template>
	<AgentTwinCompareBlock v-model:mode="mode" test-id="agent-twin-example" bubbles>
		<template #label>
			<N8nHeading
				tag="h4"
				size="medium"
				bold
				color="text-dark"
				:class="$style.title"
				:title="row.sessionTitle"
			>
				{{ row.sessionTitle }}
			</N8nHeading>
			<N8nBadge
				:variant="TWIN_OUTCOME_BADGE_VARIANTS[outcome]"
				size="small"
				:class="$style.badge"
				:data-outcome="outcome"
				data-testid="agent-twin-example-outcome"
			>
				{{ i18n.baseText(TWIN_OUTCOME_STATUS_KEYS[outcome]) }}
			</N8nBadge>
		</template>

		<template #context>
			<div :class="$style.message">
				<N8nText color="text-base">
					{{ i18n.baseText('agents.builder.twin.compare.userMessage') }}
				</N8nText>
				<N8nText
					tag="p"
					color="text-dark"
					:class="$style.userBubble"
					data-testid="agent-twin-example-input"
				>
					{{ row.input }}
				</N8nText>
			</div>
		</template>

		<template #before>
			<AgentTwinDiffText v-if="mode === 'changes'" :parts="parts" side="before" />
			<N8nMarkdown v-else :class="$style.markdown" :content="row.recordedReply" />
		</template>
		<template #after>
			<AgentTwinDiffText v-if="mode === 'changes'" :parts="parts" side="after" />
			<N8nMarkdown v-else :class="$style.markdown" :content="row.twinReply" />
		</template>

		<template #footer>
			<hr :class="$style.divider" />
			<div :class="$style.actions">
				<N8nButton
					variant="outline"
					size="small"
					data-testid="agent-twin-show-session"
					data-attr="agent-twin-show-session"
					@click="emit('showSession', row.threadId)"
				>
					{{ i18n.baseText('agents.builder.twin.example.showSession') }}
				</N8nButton>
				<N8nButton
					variant="outline"
					size="small"
					data-testid="agent-twin-next"
					data-attr="agent-twin-next"
					@click="emit('next')"
				>
					{{ i18n.baseText('agents.builder.twin.example.next') }}
					<N8nIcon icon="chevron-right" />
				</N8nButton>
			</div>
		</template>
	</AgentTwinCompareBlock>
</template>

<style lang="scss" module>
.title {
	min-width: 0;
	margin: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.badge {
	flex-shrink: 0;
	white-space: nowrap;
}

.message {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--2xs);
}

// A user message: the tail sits at the bottom right.
.userBubble {
	position: relative;
	margin: 0 0 var(--spacing--2xs);
	padding: var(--spacing--xs) var(--spacing--sm);
	border-radius: var(--radius--sm);
	background-color: var(--background--subtle);
	overflow-wrap: anywhere;

	&::after {
		content: '';
		position: absolute;
		inset-block-start: 100%;
		inset-inline-end: var(--spacing--sm);
		width: var(--spacing--xs);
		height: var(--spacing--2xs);
		background-color: inherit;
		clip-path: polygon(0 0, 100% 0, 100% 100%);
	}
}

.divider {
	margin: 0;
	border: 0;
	border-top: var(--border-width) solid var(--border-color);
}

.actions {
	display: flex;
	flex-wrap: wrap;
	justify-content: flex-end;
	gap: var(--spacing--2xs);
}

.markdown {
	overflow-wrap: anywhere;

	:global(p),
	:global(li) {
		margin: 0;
		font-size: var(--font-size--sm);
		line-height: var(--line-height--xl);
		color: inherit;
	}
}
</style>

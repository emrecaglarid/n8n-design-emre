<script setup lang="ts">
/**
 * PROTOTYPE: an Inbox row for a quality suggestion, in the pattern of `InboxListItem` of the Inbox
 * module (assistant avatar, one sentence, status dot, a badge for the source, the time). The Inbox
 * module cannot import the agents feature, so the card lives here and the demo route shows it.
 * Backend ask: an Inbox source type for quality suggestions.
 */
import { N8nAssistantAvatar, N8nBadge, N8nCard, N8nText, N8nTimeAgo } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';
import { useRootStore } from '@n8n/stores/useRootStore';

import type { QualitySuggestionFacts } from '@/features/agents/composables/useAgentQuality';

import AgentSuggestionSummary from './AgentSuggestionSummary.vue';

defineProps<{ facts: QualitySuggestionFacts; agentName: string; updatedAt: string }>();
const emit = defineEmits<{ compare: []; use: [] }>();

const i18n = useI18n();
const rootStore = useRootStore();
</script>

<template>
	<N8nCard
		:class="$style.card"
		data-source="quality_suggestion"
		data-test-id="agent-suggestion-inbox-card"
	>
		<div :class="$style.content">
			<div :class="$style.header">
				<N8nAssistantAvatar size="mini" :class="$style.avatar" />
				<N8nText bold tag="h3" :class="$style.source">{{
					i18n.baseText('agentQuality.suggestion.source')
				}}</N8nText>
				<span
					:class="$style.statusDot"
					role="img"
					:aria-label="i18n.baseText('agentQuality.inbox.status')"
				/>
			</div>
			<AgentSuggestionSummary :facts="facts" @compare="emit('compare')" @use="emit('use')" />
			<div :class="$style.meta">
				<N8nBadge variant="outline" leading-icon="bot" :class="$style.badge">{{
					agentName
				}}</N8nBadge>
				<N8nText size="xsmall" color="text-light" :class="$style.time">
					<N8nTimeAgo :date="updatedAt" :locale="rootStore.defaultLocale" />
				</N8nText>
			</div>
		</div>
	</N8nCard>
</template>

<style module lang="scss">
.card {
	padding: var(--spacing--xs);
	align-items: stretch;
	border: var(--border-width) solid var(--border-color);
}

.content {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--xs);
	width: 100%;
	min-width: 0;
}

.header {
	display: flex;
	align-items: center;
	gap: var(--spacing--2xs);
	min-width: 0;
}

.avatar {
	flex-shrink: 0;
}

.source {
	flex: 1;
	min-width: 0;
	font-size: var(--font-size--sm);
}

// The same dot as "Fix ready" in the Inbox: something waits for the builder.
.statusDot {
	flex-shrink: 0;
	width: var(--font-size--3xs);
	height: var(--font-size--3xs);
	border-radius: 50%;
	background-color: var(--color--blue-500);
}

.meta {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--spacing--sm);
}

.badge {
	border: var(--border);
	border-radius: var(--radius);
	padding: var(--spacing--4xs) var(--spacing--2xs);
	color: var(--color--text);
}

.time {
	white-space: nowrap;
}
</style>

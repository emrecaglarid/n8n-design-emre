<script setup lang="ts">
/**
 * PROTOTYPE: a static picture of the Slack direct message with the same finding as the Inbox card:
 * the same sentence, the same numbers and the same two buttons. It sends nothing.
 */
import { N8nBadge, N8nIcon, N8nText } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';

import type { QualitySuggestionFacts } from '@/features/agents/composables/useAgentQuality';

import AgentSuggestionSummary from './AgentSuggestionSummary.vue';

defineProps<{ facts: QualitySuggestionFacts; agentName: string; time: string }>();
const emit = defineEmits<{ compare: []; use: [] }>();

const i18n = useI18n();
</script>

<template>
	<div :class="$style.message" data-test-id="agent-suggestion-slack-mock">
		<span :class="$style.appIcon" aria-hidden="true"
			><N8nIcon icon="n8n-assistant" size="large"
		/></span>
		<div :class="$style.body">
			<div :class="$style.header">
				<N8nText bold size="small" color="text-dark">{{
					i18n.baseText('agentQuality.slack.app')
				}}</N8nText>
				<N8nBadge variant="outline">{{ i18n.baseText('agentQuality.slack.appBadge') }}</N8nBadge>
				<N8nText size="xsmall" color="text-light">{{ time }}</N8nText>
			</div>
			<N8nText size="small" color="text-base">{{
				i18n.baseText('agentQuality.slack.context', { interpolate: { agent: agentName } })
			}}</N8nText>
			<div :class="$style.attachment">
				<AgentSuggestionSummary :facts="facts" @compare="emit('compare')" @use="emit('use')" />
			</div>
		</div>
	</div>
</template>

<style module lang="scss">
.message {
	display: grid;
	grid-template-columns: auto 1fr;
	gap: var(--spacing--xs);
	padding: var(--spacing--sm);
	border: var(--border-width) solid var(--border-color);
	border-radius: var(--radius--lg);
	background: var(--background--surface);
}

.appIcon {
	display: grid;
	place-items: center;
	width: var(--spacing--xl);
	height: var(--spacing--xl);
	border-radius: var(--radius--lg);
	background: var(--background--subtle);
}

.body {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--3xs);
	min-width: 0;
}

.header {
	display: flex;
	align-items: baseline;
	gap: var(--spacing--2xs);
}

// A Slack attachment: a bar on the leading edge.
.attachment {
	margin-block-start: var(--spacing--3xs);
	padding-inline-start: var(--spacing--xs);
	border-inline-start: var(--spacing--5xs) solid var(--border-color--strong);
}
</style>

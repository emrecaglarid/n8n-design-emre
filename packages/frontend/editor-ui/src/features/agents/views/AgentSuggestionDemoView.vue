<script setup lang="ts">
/**
 * Dev-only demo of the suggestion path: the Inbox card and the Slack message for the suggestion that
 * waits in Improve. Both open the suggested model's page in Improve. The route exists in dev builds
 * only. GYM FAKE: the suggestion is the sample of `utils/qualitySample.ts`.
 *
 * Query: `project=<id>&agent=<id>` picks the agent that Compare opens. Without them, Compare only
 * shows a toast.
 */
import { useToast } from '@n8n/composables/useToast';
import { N8nText } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import AgentSuggestionInboxCard from '@/features/agents/components/quality/AgentSuggestionInboxCard.vue';
import AgentSuggestionSlackMock from '@/features/agents/components/quality/AgentSuggestionSlackMock.vue';
import { useAgentQuality } from '@/features/agents/composables/useAgentQuality';
import { AGENT_BUILDER_VIEW, QUALITY_SECTION_KEY } from '@/features/agents/constants';

const route = useRoute();
const router = useRouter();
const toast = useToast();
const i18n = useI18n();

const queryValue = (key: string) => {
	const value = route.query[key];
	return typeof value === 'string' && value ? value : undefined;
};
const projectId = queryValue('project');
const agentId = queryValue('agent');
const AGENT_NAME = 'Support Bot';

const quality = useAgentQuality();
const facts = computed(() => quality.suggestion.value);
const updatedAt = new Date().toISOString();
const slackTime = new Date(updatedAt).toLocaleTimeString(undefined, {
	hour: 'numeric',
	minute: '2-digit',
});

function compare(from: 'inbox' | 'slack') {
	if (!facts.value || !projectId || !agentId) {
		toast.showMessage({ type: 'info', title: i18n.baseText('agentComparison.block.inertToast') });
		return;
	}
	void router.push({
		name: AGENT_BUILDER_VIEW,
		params: { projectId, agentId },
		query: { section: QUALITY_SECTION_KEY, change: facts.value.modelId, from },
	});
}

function use() {
	toast.showMessage({ type: 'info', title: i18n.baseText('agentComparison.block.inertToast') });
}
</script>

<template>
	<div :class="$style.page" data-test-id="agent-suggestion-demo">
		<section :class="$style.section" data-test-id="demo-inbox">
			<N8nText tag="h2" size="medium" color="text-dark">Inbox</N8nText>
			<div :class="$style.inbox">
				<AgentSuggestionInboxCard
					v-if="facts"
					:facts="facts"
					:agent-name="AGENT_NAME"
					:updated-at="updatedAt"
					@compare="compare('inbox')"
					@use="use"
				/>
			</div>
		</section>
		<section :class="$style.section" data-test-id="demo-slack">
			<N8nText tag="h2" size="medium" color="text-dark">Slack direct message</N8nText>
			<div :class="$style.slack">
				<AgentSuggestionSlackMock
					v-if="facts"
					:facts="facts"
					:agent-name="AGENT_NAME"
					:time="slackTime"
					@compare="compare('slack')"
					@use="use"
				/>
			</div>
		</section>
	</div>
</template>

<style module lang="scss">
.page {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--xl);
	height: 100%;
	padding: var(--spacing--xl) var(--spacing--lg);
	overflow-y: auto;
	background: var(--background--surface);
}

.section {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--2xs);
}

// About the width of the Inbox list column.
.inbox {
	max-width: 26rem;
	padding: var(--spacing--2xs);
	border-radius: var(--radius--lg);
	background: var(--background--subtle);
}

.slack {
	max-width: 36rem;
}
</style>

<script setup lang="ts">
import { N8nIconButton } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';

import AgentHeldActionIcon from './AgentHeldActionIcon.vue';
import { simulatedSlackDraft } from './safeTestingVariants';

/** Local design exploration (`st_slack=mode`): the composer writes a simulated Slack message. */
const i18n = useI18n();
</script>

<template>
	<div :class="$style.header" data-testid="agent-simulated-slack-composer-header">
		<div :class="$style.row">
			<AgentHeldActionIcon
				:action="{ icon: 'message-square', nodeType: 'n8n-nodes-base.slack' }"
				:size="14"
			/>
			<span :class="$style.kind">{{ i18n.baseText('agents.testRun.explore.slack.kind') }}</span>
			<N8nIconButton
				icon="x"
				variant="ghost"
				size="xsmall"
				:class="$style.close"
				:aria-label="i18n.baseText('generic.close')"
				@click="simulatedSlackDraft.active = false"
			/>
		</div>
		<span :class="$style.meta">
			{{ i18n.baseText('agents.testRun.explore.slack.in') }}
			<input v-model="simulatedSlackDraft.channel" :class="$style.field" size="8" />
			{{ i18n.baseText('agents.testRun.explore.slack.from') }}
			<input v-model="simulatedSlackDraft.sender" :class="$style.field" size="9" />
		</span>
		<span :class="$style.note">{{
			i18n.baseText('agents.testRun.explore.slack.notPostedShort')
		}}</span>
	</div>
</template>

<style module lang="scss">
.header {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--5xs);
	width: 100%;
	padding-bottom: var(--spacing--3xs);
	border-bottom: var(--border-width) dashed var(--border-color--strong);
	font-size: var(--font-size--2xs);
	line-height: var(--line-height--md);
}

.row {
	display: flex;
	align-items: center;
	gap: var(--spacing--3xs);
	min-width: 0;
}

.kind {
	color: var(--text-color);
	font-weight: var(--font-weight--bold);
	white-space: nowrap;
}

.meta {
	display: inline-flex;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--spacing--4xs);
	min-width: 0;
	color: var(--text-color--subtle);
}

.field {
	padding: 0 var(--spacing--4xs);
	border: var(--border);
	border-radius: var(--radius--sm);
	background: var(--background--surface);
	color: var(--text-color);
	font: inherit;
	font-weight: var(--font-weight--medium);
}

.close {
	margin-inline-start: auto;
}

.note {
	color: var(--text-color--subtle);
}
</style>

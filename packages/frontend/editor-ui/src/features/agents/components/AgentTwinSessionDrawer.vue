<script setup lang="ts">
/**
 * The full session behind one twin comparison, in a side pane. It shows the
 * same timeline as the session page, so the owner can read it without
 * leaving the Improvements tab.
 */
import { ElDrawer } from 'element-plus';
import { N8nIconButton, N8nText } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';

import { injectAgentPersonalisation } from '../channels/agentPersonalisation';
import AgentSessionTimelinePanel from './AgentSessionTimelinePanel.vue';

defineProps<{
	projectId: string;
	agentId: string;
	/** The session to show. `null` closes the pane. */
	threadId: string | null;
	title: string;
}>();

const emit = defineEmits<{
	close: [];
}>();

const i18n = useI18n();
const personalisation = injectAgentPersonalisation();
</script>

<template>
	<ElDrawer
		:model-value="threadId !== null"
		direction="rtl"
		size="min(64rem, 90vw)"
		:with-header="false"
		append-to-body
		:class="$style.drawer"
		@close="emit('close')"
	>
		<div v-if="threadId" :class="$style.pane" data-testid="agent-twin-session-pane">
			<header :class="$style.header">
				<N8nText bold color="text-dark" :class="$style.title">{{ title }}</N8nText>
				<N8nIconButton
					icon="x"
					variant="ghost"
					size="small"
					:aria-label="i18n.baseText('agents.builder.twin.session.close')"
					data-testid="agent-twin-session-close"
					@click="emit('close')"
				/>
			</header>
			<div :class="$style.timeline">
				<AgentSessionTimelinePanel
					:project-id="projectId"
					:agent-id="agentId"
					:thread-id="threadId"
					:personalisation="personalisation"
				/>
			</div>
		</div>
	</ElDrawer>
</template>

<style lang="scss" module>
.drawer {
	background-color: var(--background--surface);

	:global(.el-drawer__body) {
		display: flex;
		padding: 0;
		overflow: hidden;
	}
}

.pane {
	display: flex;
	flex: 1;
	flex-direction: column;
	gap: var(--spacing--2xs);
	min-width: 0;
	min-height: 0;
	padding: var(--spacing--lg);
}

.header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--spacing--2xs);
}

.title {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.timeline {
	display: flex;
	flex: 1;
	min-height: 0;
}
</style>

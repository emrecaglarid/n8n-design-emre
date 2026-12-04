<script setup lang="ts">
/**
 * The Improvements tab. Checks run in the background, so the tab has three levels:
 * a calm empty state, an improvement tile when a better version is ready, and
 * the "What's new" details behind that tile.
 */
import { computed, inject, onMounted, watch } from 'vue';
import type { AgentTwinDismissReason } from '@n8n/api-types';
import { useToast } from '@n8n/composables/useToast';
import { useI18n } from '@n8n/i18n';

import { agentsEventBus } from '../agents.eventBus';
import { useAgentTwinStore } from '../agentTwin.store';
import { AGENT_CONFIG_WRITE_KEY } from './agentBuilderInjectionKeys';
import AgentTwinDetails from './AgentTwinDetails.vue';
import AgentTwinEmptyState from './AgentTwinEmptyState.vue';
import AgentTwinUpdateCard from './AgentTwinUpdateCard.vue';

const props = defineProps<{
	projectId: string;
	agentId: string;
	agentName?: string;
	/** No `agent:update`: the improvement shows, but nothing can be changed. */
	disabled?: boolean;
	/** An unsaved agent has no conversations to check. */
	agentUnsaved?: boolean;
}>();

const i18n = useI18n();
const toast = useToast();
const store = useAgentTwinStore();
// The builder saves pending edits first and reloads the config afterwards, so
// Publish shows the accepted change as unpublished.
const runConfigWrite = inject(AGENT_CONFIG_WRITE_KEY, null);

const report = computed(() => store.reportsByAgentId[props.agentId] ?? null);
const checking = computed(() => store.checkingByAgentId[props.agentId] === true);
const action = computed(() => store.actionByAgentId[props.agentId]);
const updateReady = computed(
	() => report.value?.status === 'better' && report.value.state === 'open',
);
const detailsOpen = computed(() => store.detailsOpenByAgentId[props.agentId] === true);

const load = async () => {
	if (!props.agentId || props.agentUnsaved) return;
	try {
		await store.fetchReport(props.projectId, props.agentId);
	} catch (error) {
		toast.showError(error, i18n.baseText('agents.builder.twin.loadError'));
	}
};

const onAccept = async () => {
	const { projectId, agentId } = props;
	const write = async () => await store.accept(projectId, agentId);
	try {
		if (runConfigWrite) {
			await runConfigWrite(write);
		} else {
			// Without a builder there is nothing to reload, so other surfaces refresh.
			await write();
			agentsEventBus.emit('agentUpdated', { agentId, source: 'agent-twin' });
		}
	} catch (error) {
		toast.showError(error, i18n.baseText('agents.builder.twin.acceptError'));
	}
};

const onDismiss = async (reason: AgentTwinDismissReason) => {
	try {
		await store.dismiss(props.projectId, props.agentId, reason);
	} catch (error) {
		toast.showError(error, i18n.baseText('agents.builder.twin.dismissError'));
	}
};

onMounted(load);
watch(() => props.agentId, load);
</script>

<template>
	<section :class="$style.panel" data-testid="agent-twin-panel">
		<AgentTwinDetails
			v-if="updateReady && report && detailsOpen"
			:project-id="projectId"
			:agent-id="agentId"
			:report="report"
			:disabled="disabled"
			:action="action"
			@back="store.closeDetails(agentId)"
			@accept="onAccept"
			@dismiss="onDismiss"
		/>
		<AgentTwinUpdateCard
			v-else-if="updateReady && report"
			:report="report"
			:agent-name="agentName"
			:dismiss-disabled="disabled || action !== undefined"
			:dismiss-loading="action === 'dismiss'"
			@view="store.openDetails(agentId)"
			@dismiss="onDismiss"
		/>
		<AgentTwinEmptyState v-else :report="report" :checking="checking" />
	</section>
</template>

<style lang="scss" module>
.panel {
	width: 100%;
}
</style>

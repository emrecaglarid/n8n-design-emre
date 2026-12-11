<script setup lang="ts">
/**
 * Thumbs up under a reply in the test chat, or on a Play all result: it adds the chat to Examples,
 * or removes it, the same as the thumbs up in Sessions. Only a builder who can edit the agent sees it.
 */
import { useToast } from '@n8n/composables/useToast';
import { N8nIconButton, N8nTooltip } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';
import { computed } from 'vue';

import { useAgentGoldCasesStore } from '@/features/agents/agentGoldCases.store';
import { useAgentQualityLocalStore } from '@/features/agents/agentQualityLocal.store';
import { useAgentPermissions } from '@/features/agents/composables/useAgentPermissions';
import { useAgentEvalsFlag } from '@/features/ai/evaluation.ee/composables/useAgentEvalsFlag';

const props = defineProps<{ projectId: string; agentId: string; sessionId: string }>();

const i18n = useI18n();
const toast = useToast();
const goldCasesStore = useAgentGoldCasesStore();
const local = useAgentQualityLocalStore();
const isEvalsEnabled = useAgentEvalsFlag();
const { canUpdate } = useAgentPermissions(() => props.projectId);

const visible = computed(() => isEvalsEnabled.value && canUpdate.value);
const isExample = computed(() => goldCasesStore.stateFor(props.sessionId) === 'gold');
const label = computed(() =>
	i18n.baseText(isExample.value ? 'agentChat.removeExample' : 'agentChat.markExample'),
);

async function toggle() {
	if (!isExample.value) local.markedByYou(props.sessionId);
	try {
		await goldCasesStore.setState(
			props.projectId,
			props.agentId,
			props.sessionId,
			isExample.value ? 'rejected' : 'gold',
		);
	} catch (error) {
		toast.showError(error, i18n.baseText('agentSessions.goldCase.error.title'));
	}
}
</script>

<template>
	<N8nTooltip v-if="visible" placement="bottom" :show-after="300" :content="label">
		<N8nIconButton
			variant="ghost"
			icon="thumbs-up"
			size="small"
			icon-size="medium"
			:class="[$style.button, { [$style.active]: isExample }]"
			:aria-label="label"
			:aria-pressed="isExample"
			data-test-id="agent-chat-mark-example"
			@click="toggle"
		/>
	</N8nTooltip>
</template>

<style module lang="scss">
// A quiet outline icon. It gets the text colour when the chat is an example, never a fill.
.button {
	color: var(--text-color--subtle);
}

.active {
	color: var(--text-color);
}
</style>

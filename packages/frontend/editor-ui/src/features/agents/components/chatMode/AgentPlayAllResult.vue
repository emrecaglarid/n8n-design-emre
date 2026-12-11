<script setup lang="ts">
import { useI18n } from '@n8n/i18n';
import { computed } from 'vue';

import AgentChatExampleButton from '@/features/agents/components/quality/AgentChatExampleButton.vue';

import AgentPlayAllOutcome from './AgentPlayAllOutcome.vue';
import { playAllDoneStyle, playAllGoalKey, type PlayAllRun } from './playAllScenarios';

/**
 * Local design exploration: the end of a Play all chat. The same pattern as its
 * done tile: the status, the goal, the goal check's reason in full, and a way to
 * fix the agent when the goal was not reached.
 */
const props = withDefaults(
	defineProps<{ run: PlayAllRun; canFix?: boolean; projectId?: string; agentId?: string }>(),
	{ canFix: false, projectId: undefined, agentId: undefined },
);

const emit = defineEmits<{ fix: [] }>();

const i18n = useI18n();

const goal = computed(() => {
	const key = playAllGoalKey(props.run.scenarioId);
	return key ? i18n.baseText(key) : '';
});
</script>

<template>
	<div
		:class="[$style.result, run.verdict === 'achieved' ? $style.reached : $style.notReached]"
		role="status"
		data-testid="agent-play-all-result"
		:data-verdict="run.verdict"
	>
		<AgentPlayAllOutcome
			:run="run"
			:title="goal"
			:status-style="playAllDoneStyle"
			:can-fix="canFix"
			:clamp="false"
			@fix="emit('fix')"
		/>
		<!-- A thumbs up adds this chat to Examples, as in Sessions. -->
		<AgentChatExampleButton
			v-if="projectId && agentId && run.sessionId"
			:project-id="projectId"
			:agent-id="agentId"
			:session-id="run.sessionId"
			:class="$style.mark"
		/>
	</div>
</template>

<style module lang="scss">
/* One quiet row that closes the chat, tinted like its tile. The thumbs up sits at its end. */
.result {
	display: flex;
	align-items: flex-start;
	gap: var(--spacing--2xs);
	padding: var(--spacing--sm);
	border: var(--border);
	border-radius: var(--radius--lg);
}

.result > :first-child {
	flex: 1;
	min-width: 0;
}

.mark {
	flex-shrink: 0;
}

.reached {
	background-color: color-mix(in srgb, var(--background--success) 45%, var(--background--surface));
}

.notReached {
	background-color: color-mix(in srgb, var(--background--danger) 45%, var(--background--surface));
}
</style>

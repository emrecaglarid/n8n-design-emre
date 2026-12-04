<script setup lang="ts">
/**
 * Header button next to Publish. It shows only while an improvement is ready that the
 * owner has not acted on. It also keeps the twin's report fresh while the
 * builder is open, so the pill and the Improvements tab share one answer.
 */
import { computed } from 'vue';
import { N8nButton } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';

import { useAgentEvalsFlag } from '@/features/ai/evaluation.ee/composables/useAgentEvalsFlag';
import { useAgentTwinStore } from '../agentTwin.store';
import { useAgentTwinPolling } from '../composables/useAgentTwinPolling';

const props = defineProps<{
	projectId: string;
	agentId: string;
	/** An unsaved agent has no report to load. */
	agentUnsaved?: boolean;
}>();

const emit = defineEmits<{
	open: [];
}>();

const i18n = useI18n();
const store = useAgentTwinStore();
// The pill leads to the Improvements tab, which only exists behind this flag.
const isEvalsEnabled = useAgentEvalsFlag();

const visible = computed(() => {
	if (!isEvalsEnabled.value) return false;
	const report = store.reportsByAgentId[props.agentId];
	return report?.status === 'better' && report.state === 'open';
});

useAgentTwinPolling({
	projectId: () => props.projectId,
	agentId: () => props.agentId,
	enabled: () => isEvalsEnabled.value && !props.agentUnsaved,
});

// The pill skips the improvement tile: the owner already knows it is there.
const onClick = () => {
	store.openDetails(props.agentId);
	emit('open');
};
</script>

<template>
	<!-- Outline at the default size, like Publish and Finish setup next to it. -->
	<Transition
		:enter-from-class="$style.enterFrom"
		:enter-active-class="$style.enterActive"
		:leave-to-class="$style.leaveTo"
		:leave-active-class="$style.leaveActive"
	>
		<N8nButton
			v-if="visible"
			variant="outline"
			data-testid="agent-twin-pill"
			data-attr="agent-twin-pill"
			@click="onClick"
		>
			{{ i18n.baseText('agents.builder.twin.pill') }}
		</N8nButton>
	</Transition>
</template>

<style lang="scss" module>
.enterActive {
	transition:
		opacity var(--duration--snappy) var(--easing--ease-out),
		transform var(--duration--snappy) var(--easing--ease-out-quart);
}

.leaveActive {
	transition: opacity var(--duration--snappy) var(--easing--ease-out);
}

.enterFrom {
	opacity: 0;
	transform: scale(0.9);
}

.leaveTo {
	opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
	.enterActive,
	.leaveActive {
		transition: none;
	}
}
</style>

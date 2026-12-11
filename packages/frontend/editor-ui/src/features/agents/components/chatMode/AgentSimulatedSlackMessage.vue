<script setup lang="ts">
import { useI18n } from '@n8n/i18n';
import { computed } from 'vue';

import AgentHeldActionIcon from './AgentHeldActionIcon.vue';
import type { SimulatedSlackMessage } from './safeTestingVariants';

/**
 * Local design exploration: an incoming Slack message or email in the test chat.
 * It sits in the normal user bubble: the app logo, a header line, a detail line,
 * then the text.
 */
const props = defineProps<{ message: SimulatedSlackMessage }>();

const i18n = useI18n();

const isEmail = computed(() => props.message.source === 'email');

const sourceIcon = computed(() =>
	isEmail.value
		? { icon: 'mail' as const, nodeType: 'n8n-nodes-base.gmail' }
		: { icon: 'message-square' as const, nodeType: 'n8n-nodes-base.slack' },
);

const header = computed(() =>
	isEmail.value
		? i18n.baseText('agents.testRun.explore.incoming.email', {
				interpolate: { sender: props.message.sender },
			})
		: i18n.baseText('agents.testRun.explore.incoming.slack', {
				interpolate: { channel: props.message.channel },
			}),
);

const detail = computed(() =>
	isEmail.value
		? i18n.baseText('agents.testRun.explore.incoming.emailTo', {
				interpolate: { inbox: props.message.channel },
			})
		: i18n.baseText('agents.testRun.explore.incoming.slackFrom', {
				interpolate: { sender: props.message.sender },
			}),
);
</script>

<template>
	<div
		:class="$style.card"
		data-testid="agent-simulated-slack-message"
		:data-source="props.message.source ?? 'slack'"
	>
		<div :class="$style.row">
			<AgentHeldActionIcon :action="sourceIcon" :size="16" :class="$style.icon" />
			<span :class="$style.itemText">
				<span :class="$style.header">{{ header }}</span>
				<span :class="$style.detail">{{ detail }}</span>
			</span>
		</div>
		<p :class="$style.text">{{ props.message.text }}</p>
	</div>
</template>

<style module lang="scss">
/* The content of a user bubble: the app logo, a header line, a detail line, then the text. */
.card {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--2xs);
	min-width: 0;
	text-align: start;
	white-space: normal;
}

.row {
	display: flex;
	align-items: flex-start;
	gap: var(--spacing--xs);
}

/* Lines up with the header line. */
.icon {
	flex-shrink: 0;
	margin-top: var(--spacing--5xs);
}

.itemText {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--5xs);
	min-width: 0;
}

.header,
.detail {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.header {
	color: var(--text-color);
	font-size: var(--font-size--sm);
	font-weight: var(--font-weight--medium);
	line-height: var(--line-height--md);
}

.detail {
	color: var(--text-color--subtle);
	font-size: var(--font-size--xs);
	line-height: var(--line-height--md);
}

.text {
	margin: 0;
	white-space: pre-wrap;
	/* The size and leading of any user message. */
	color: inherit;
	font-size: inherit;
	line-height: inherit;
}
</style>

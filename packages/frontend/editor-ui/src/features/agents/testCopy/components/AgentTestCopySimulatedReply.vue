<script setup lang="ts">
import type { AgentTestChange } from '@n8n/api-types';
import { N8nIcon } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';
import { computed } from 'vue';

import AgentPersonalisationIcon from '../../components/AgentPersonalisationIcon.vue';
import { useOptionalAgentTestCopyStore } from '../testCopy.store';
import { getStarterPersonName } from '../testCopy.utils';
import AgentTestCopyAppIcon from './AgentTestCopyAppIcon.vue';
import AgentTestCopyTurnChanges from './AgentTestCopyTurnChanges.vue';

/**
 * The agent's reply in a test, with the actions it held. When framed, one
 * dashed card holds them as one list: the message first, then each held
 * action. The tool calls that ran stay above, outside it.
 */
const props = defineProps<{
	framed: boolean;
	/** The channel of a Slack session, for example "#support". The reply is a post there. */
	slackChannel?: string;
	changes?: AgentTestChange[];
	/** The reply text. Without it the list has no message row. */
	replyText?: string;
}>();

const i18n = useI18n();
const store = useOptionalAgentTestCopyStore();

const messageLabel = computed(() => {
	if (!props.replyText?.trim()) return undefined;
	if (props.slackChannel) {
		return i18n.baseText('agents.testCopy.would.postIn', {
			interpolate: { channel: props.slackChannel },
		});
	}
	const name = getStarterPersonName(store?.firstMessageText ?? '', store?.suggestions ?? []);
	return name
		? i18n.baseText('agents.testCopy.would.replyTo', { interpolate: { name } })
		: i18n.baseText('agents.testCopy.would.reply');
});
</script>

<template>
	<div v-if="framed" :class="$style.frame" data-testid="agent-test-copy-simulated-reply">
		<!-- The dashes are drawn in SVG: a CSS dashed border cannot set the dash length. -->
		<svg :class="$style.dashes" aria-hidden="true">
			<rect :class="$style.dashRect" x="0.5" y="0.5" />
		</svg>
		<span :class="$style.label">
			<N8nIcon icon="pause" :size="12" />
			{{ i18n.baseText('agents.testCopy.held.label') }}
		</span>
		<AgentTestCopyTurnChanges
			:changes="changes ?? []"
			:message-label="messageLabel"
			:message-text="replyText"
			:message-is-post="Boolean(slackChannel)"
		>
			<template #messageIcon>
				<AgentTestCopyAppIcon v-if="slackChannel" app-key="slack" :size="16" />
				<AgentPersonalisationIcon
					v-else
					:personalisation="store?.agentPersonalisation"
					:size="16"
				/>
			</template>
			<template #message><slot /></template>
		</AgentTestCopyTurnChanges>
	</div>
	<div v-else :class="$style.plain">
		<slot />
		<AgentTestCopyTurnChanges v-if="changes?.length" :changes="changes" />
	</div>
</template>

<style lang="scss" module>
/* One white card, also on the tinted background of a Slack session. */
.frame {
	position: relative;
	display: flex;
	flex-direction: column;
	gap: var(--spacing--3xs);
	margin-block: var(--spacing--2xs);
	padding: var(--spacing--xs) var(--spacing--sm) var(--spacing--sm);
	border-radius: var(--radius--lg);
	background-color: var(--background--surface);
}

.dashes {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	overflow: visible;
	pointer-events: none;
}

.dashRect {
	width: calc(100% - 1px);
	height: calc(100% - 1px);
	rx: var(--radius--lg);
	fill: none;
	stroke: var(--border-color--strong);
	stroke-width: 1px;
	stroke-dasharray: 6 4;
}

/* Not framed: the reply lays out as if this wrapper were not there. */
.plain {
	display: contents;
}

.label {
	display: inline-flex;
	align-items: center;
	gap: var(--spacing--4xs);
	color: var(--text-color--subtle);
	font-size: var(--font-size--2xs);
	font-weight: var(--font-weight--medium);
	line-height: var(--line-height--md);
}
</style>

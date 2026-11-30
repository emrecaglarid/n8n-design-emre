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

/** "4 actions on hold": the count is the held actions, not the reply row. */
const headerLabel = computed(() => {
	const count = props.changes?.length ?? 0;
	return count > 0
		? i18n.baseText('agents.testCopy.held.count', {
				adjustToNumber: count,
				interpolate: { count: String(count) },
			})
		: i18n.baseText('agents.testCopy.held.label');
});
</script>

<template>
	<div v-if="framed" :class="$style.frame" data-testid="agent-test-copy-simulated-reply">
		<!-- The dashes are drawn in SVG: a CSS dashed border cannot set the dash length. -->
		<svg :class="$style.dashes" aria-hidden="true">
			<rect :class="$style.dashRect" x="0.5" y="0.5" />
		</svg>
		<!-- The card's header; in a Slack session it stays in view while a long post scrolls. -->
		<span
			:class="[$style.label, { [$style.sticky]: slackChannel }]"
			data-testid="agent-test-copy-held-label"
		>
			<N8nIcon icon="pause" :size="14" />
			{{ headerLabel }}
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
	/* Header and footer bands run to the inside of the dashed border, on a grey one step darker than the card. */
	--test-copy--card-inset: calc(var(--spacing--md) - 1px);
	--test-copy--card-band: var(--background--subtle);
	--test-copy--card-band-radius: calc(var(--radius--lg) - 1px);
	--test-copy--footer-line: none;

	position: relative;
	display: flex;
	flex-direction: column;
	margin-block: var(--spacing--sm);
	padding: var(--spacing--sm) var(--spacing--md) var(--spacing--md);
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

/* The header band: grey, from the card's top edge, apart from the rows. */
.label {
	display: flex;
	align-items: center;
	gap: var(--spacing--3xs);
	margin: calc(var(--spacing--sm) * -1 + 1px) calc(var(--test-copy--card-inset) * -1)
		var(--spacing--2xs);
	padding: calc(var(--spacing--sm) - 1px) var(--test-copy--card-inset) var(--spacing--sm);
	border-radius: var(--test-copy--card-band-radius) var(--test-copy--card-band-radius) 0 0;
	background-color: var(--test-copy--card-band);
	color: var(--text-color);
	font-size: var(--font-size--sm);
	font-weight: var(--font-weight--medium);
	line-height: var(--line-height--md);
}

/* Sticks under the thread's header (its height comes from the thread note). */
.sticky {
	position: sticky;
	top: var(--test-copy--note-height, 0);
	z-index: 1;
}
</style>

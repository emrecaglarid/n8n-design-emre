<script setup lang="ts">
import type { AgentTestChange } from '@n8n/api-types';
import { useI18n } from '@n8n/i18n';

import AgentTestCopyTurnChanges from './AgentTestCopyTurnChanges.vue';

/**
 * The agent's reply in a test, with the actions it held. When framed, a dashed
 * border wraps both: what the agent said, and what it would have done. The
 * tool calls that ran stay above, outside it.
 */
defineProps<{
	framed: boolean;
	/** A Slack session: the reply is what the agent would post. */
	slack?: boolean;
	changes?: AgentTestChange[];
}>();

const i18n = useI18n();
</script>

<template>
	<div v-if="framed" :class="$style.frame" data-testid="agent-test-copy-simulated-reply">
		<span :class="$style.label">
			{{
				i18n.baseText(slack ? 'agents.testCopy.reply.labelSlack' : 'agents.testCopy.reply.label')
			}}
		</span>
		<slot />
		<div v-if="changes?.length" :class="$style.held">
			<AgentTestCopyTurnChanges :changes="changes" />
		</div>
	</div>
	<div v-else :class="$style.plain">
		<slot />
		<AgentTestCopyTurnChanges v-if="changes?.length" :changes="changes" />
	</div>
</template>

<style lang="scss" module>
.frame {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--3xs);
	margin-block: var(--spacing--2xs);
	padding: var(--spacing--xs) var(--spacing--sm) var(--spacing--sm);
	border: var(--border-width) dashed var(--border-color);
	border-radius: var(--radius--lg);
}

/* Not framed: the reply lays out as if this wrapper were not there. */
.plain {
	display: contents;
}

.label {
	color: var(--text-color--subtle);
	font-size: var(--font-size--2xs);
	font-weight: var(--font-weight--medium);
	line-height: var(--line-height--md);
}

/* A hairline sets the held actions apart from the reply above. */
.held {
	margin-top: var(--spacing--2xs);
	padding-top: var(--spacing--2xs);
	border-top: var(--border-width) solid var(--border-color--light, var(--border-color));
}
</style>

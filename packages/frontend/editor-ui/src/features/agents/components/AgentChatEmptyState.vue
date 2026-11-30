<script setup lang="ts">
import { N8nIcon, N8nText, type IconName } from '@n8n/design-system';

import type { AgentJsonConfig } from '../types';
import AgentPersonalisationIcon from './AgentPersonalisationIcon.vue';
import AgentTestCopyEmptyNote from '../testCopy/components/AgentTestCopyEmptyNote.vue';
import AgentTestCopyLeash from '../testCopy/components/AgentTestCopyLeash.vue';
import { useTestCopyChat } from '../testCopy/useTestCopyChat';
import { useI18n } from '@n8n/i18n';

const i18n = useI18n();
const { isActive: isTestCopyActive } = useTestCopyChat();

defineProps<{
	agentConfig: AgentJsonConfig | null;
	/** A plain icon for a built-in agent, such as n8n Assistant. Replaces the icon tile. */
	icon?: IconName;
}>();
</script>

<template>
	<div :class="$style.emptyState">
		<N8nIcon v-if="icon" :icon="icon" :size="40" :class="$style.icon" />
		<!-- In a test chat the avatar is a balloon on a string: it can act, but only so far. -->
		<AgentTestCopyLeash
			v-else-if="isTestCopyActive"
			:personalisation="agentConfig?.personalisation"
			:class="$style.icon"
		>
			<AgentPersonalisationIcon :personalisation="agentConfig?.personalisation" :size="64" />
		</AgentTestCopyLeash>
		<AgentPersonalisationIcon
			v-else
			:personalisation="agentConfig?.personalisation"
			:class="$style.icon"
			:size="64"
		/>
		<!-- In a test chat: the name, a "Safe testing" tag, and what a test does with the user's apps. -->
		<template v-if="isTestCopyActive">
			<N8nText tag="h3" step="xl" bold :class="$style.line">{{ agentConfig?.name }}</N8nText>
			<span :class="$style.tag" data-testid="agent-test-copy-safe-tag">
				<N8nIcon icon="flask-conical" :size="12" />
				{{ i18n.baseText('agents.testCopy.emptyState.tag') }}
			</span>
			<span :class="[$style.line, $style.facts]" data-testid="agent-test-copy-facts">
				<span :class="$style.fact">
					<N8nIcon icon="play" :size="12" :class="$style.factIcon" />
					{{ i18n.baseText('agents.testCopy.emptyState.reads') }}
				</span>
				<span :class="$style.fact">
					<N8nIcon icon="pause" :size="12" :class="$style.factIcon" />
					{{ i18n.baseText('agents.testCopy.emptyState.holds') }}
				</span>
			</span>
		</template>
		<template v-else>
			<N8nText tag="h3" step="xl" bold>{{ agentConfig?.name }}</N8nText>
			<N8nText step="sm" color="text-light">
				{{ i18n.baseText('agents.chat.emptyState.description') }}
			</N8nText>
		</template>
		<AgentTestCopyEmptyNote />
	</div>
</template>

<style module lang="scss">
@use '@n8n/design-system/css/mixins/motion';

.emptyState {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	height: 100%;
	gap: var(--spacing--3xs);

	> * {
		@include motion.fade-in-up;
		animation-fill-mode: backwards;
	}

	> :nth-child(2) {
		animation-delay: 0.2s;
	}

	> :nth-child(n + 3) {
		animation-delay: 0.4s;
	}
}

/* Same side gutter as the suggestions below, so the text never touches a narrow pane's edge. */
.line {
	box-sizing: border-box;
	max-width: 100%;
	padding-inline: var(--spacing--md);
	text-align: center;
	text-wrap: balance;
}

/* The two lines start at the same edge, so their icons line up. */
.facts {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: var(--spacing--3xs);
}

.fact {
	display: inline-flex;
	align-items: center;
	gap: var(--spacing--2xs);
	color: var(--text-color--subtle);
	font-size: var(--font-size--sm);
	line-height: var(--line-height--md);
}

.factIcon {
	flex-shrink: 0;
	color: var(--text-color);
}

/* A small pill under the name: the pane is a safe test. */
.tag {
	display: inline-flex;
	align-items: center;
	gap: var(--spacing--4xs);
	margin-block: var(--spacing--4xs) var(--spacing--2xs);
	padding: var(--spacing--5xs) var(--spacing--2xs);
	border-radius: var(--radius--full);
	background-color: var(--background--subtle);
	color: var(--text-color--subtle);
	font-size: var(--font-size--xs);
	font-weight: var(--font-weight--medium);
	line-height: var(--line-height--md);
}

.icon {
	margin-bottom: var(--spacing--3xs);
}
</style>

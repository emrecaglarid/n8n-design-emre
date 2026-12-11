<script setup lang="ts">
import { computed } from 'vue';

import AgentMarkdownChunk from '../AgentMarkdownChunk.vue';
import AgentNotSentBadge from './AgentNotSentBadge.vue';
import { SENT_CLAIM_PATTERN } from './safeTestingVariants';

/**
 * Local design exploration (`st_held=reply`): marks each paragraph of a reply that
 * claims a send or a change, when the reply's writes were held.
 */
const props = defineProps<{ source: string }>();

const paragraphs = computed(() =>
	props.source
		.split(/\n{2,}/)
		.filter((text) => text.trim().length > 0)
		.map((text, index) => ({ key: index, text, claim: SENT_CLAIM_PATTERN.test(text) })),
);
</script>

<template>
	<div :class="$style.reply">
		<template v-for="paragraph in paragraphs" :key="paragraph.key">
			<div v-if="paragraph.claim" :class="$style.claim" data-testid="agent-reply-not-sent">
				<AgentNotSentBadge size="xsmall" :class="$style.badge" />
				<AgentMarkdownChunk :source="paragraph.text" />
			</div>
			<AgentMarkdownChunk v-else :source="paragraph.text" />
		</template>
	</div>
</template>

<style module lang="scss">
.reply {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--xs);
}

.claim {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: var(--spacing--4xs);
	padding-inline-start: var(--spacing--xs);
	border-inline-start: var(--spacing--5xs) solid var(--color--warning--tint-1);
}

.badge {
	margin-top: var(--spacing--5xs);
}
</style>

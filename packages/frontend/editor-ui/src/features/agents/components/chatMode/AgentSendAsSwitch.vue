<script setup lang="ts">
import { N8nSegmentControl } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';
import { computed } from 'vue';

import { simulatedSlackDraft } from './safeTestingVariants';

/** Local design exploration (`st_slack=switch`): who the next test message comes from. */
const i18n = useI18n();

const value = computed({
	get: () => (simulatedSlackDraft.active ? 'slack' : 'you'),
	set: (next: string) => {
		simulatedSlackDraft.active = next === 'slack';
	},
});

const options = computed(() => [
	{ label: i18n.baseText('agents.testRun.explore.sendAs.you'), value: 'you' },
	{ label: i18n.baseText('agents.testRun.explore.sendAs.slack'), value: 'slack' },
]);
</script>

<template>
	<div :class="$style.switch" data-testid="agent-send-as-switch">
		<div :class="$style.row">
			<span :class="$style.label">{{ i18n.baseText('agents.testRun.explore.sendAs.label') }}</span>
			<N8nSegmentControl v-model="value" :options="options" size="small" />
		</div>
		<div v-if="simulatedSlackDraft.active" :class="$style.details">
			{{ i18n.baseText('agents.testRun.explore.slack.in') }}
			<input v-model="simulatedSlackDraft.channel" :class="$style.field" size="9" />
			{{ i18n.baseText('agents.testRun.explore.slack.from') }}
			<input v-model="simulatedSlackDraft.sender" :class="$style.field" size="10" />
		</div>
		<span v-if="simulatedSlackDraft.active" :class="$style.label">
			{{ i18n.baseText('agents.testRun.explore.slack.notPostedShort') }}
		</span>
	</div>
</template>

<style module lang="scss">
.switch {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--3xs);
	padding: 0 var(--spacing--4xs) var(--spacing--2xs);
	font-size: var(--font-size--2xs);
	line-height: var(--line-height--md);
}

.row {
	display: flex;
	align-items: center;
	gap: var(--spacing--2xs);
}

.label {
	color: var(--text-color--subtle);
}

.details {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--spacing--4xs);
	color: var(--text-color--subtle);
}

.field {
	padding: 0 var(--spacing--4xs);
	border: var(--border);
	border-radius: var(--radius--sm);
	background: var(--background--surface);
	color: var(--text-color);
	font: inherit;
	font-weight: var(--font-weight--medium);
}
</style>

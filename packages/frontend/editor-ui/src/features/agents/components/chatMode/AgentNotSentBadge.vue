<script setup lang="ts">
import { N8nIcon } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';

const props = withDefaults(defineProps<{ size?: 'small' | 'xsmall' }>(), { size: 'small' });

const i18n = useI18n();
</script>

<template>
	<span
		:class="[$style.badge, props.size === 'xsmall' && $style.xsmall]"
		data-testid="agent-not-sent-badge"
	>
		<N8nIcon icon="circle-pause" :size="props.size === 'xsmall' ? 'xsmall' : 'small'" />
		{{ i18n.baseText('agents.testRun.explore.notSent') }}
	</span>
</template>

<style module lang="scss">
.badge {
	display: inline-flex;
	flex-shrink: 0;
	align-items: center;
	gap: var(--spacing--5xs);
	padding: var(--spacing--5xs) var(--spacing--3xs);
	border-radius: var(--radius--full);
	background: var(--background--warning);
	color: var(--text-color--warning);
	font-size: var(--font-size--2xs);
	font-weight: var(--font-weight--bold);
	line-height: var(--line-height--sm);
	white-space: nowrap;
}

.xsmall {
	padding: 0 var(--spacing--4xs);
	font-size: var(--font-size--3xs);
}
</style>

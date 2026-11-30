<script setup lang="ts">
import { N8nIcon } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';

/**
 * One row of the held list: an icon, what the agent would do, and on the right
 * edge a chevron (with "Preview" on hover). The whole row opens its content.
 */
defineProps<{ label: string; open: boolean }>();
const emit = defineEmits<{ toggle: [] }>();

const i18n = useI18n();
</script>

<template>
	<div :class="$style.item" data-testid="agent-test-copy-held-row">
		<button
			type="button"
			:class="$style.row"
			:aria-expanded="open"
			data-attr="agent-test-copy-held-row"
			@click="emit('toggle')"
		>
			<span :class="$style.icon"><slot name="icon" /></span>
			<span :class="$style.label" :title="label">{{ label }}</span>
			<span :class="$style.affordance">
				<span :class="$style.preview">{{ i18n.baseText('agents.testCopy.held.preview') }}</span>
				<N8nIcon :icon="open ? 'chevron-up' : 'chevron-down'" :size="14" />
			</span>
		</button>
		<div v-if="open" :class="$style.content">
			<slot />
		</div>
	</div>
</template>

<style lang="scss" module>
.item + .item {
	border-top: var(--border-width) solid var(--border-color--light, var(--border-color));
}

/* A plain line, not a button: no fill, no border. */
.row {
	display: flex;
	align-items: center;
	gap: var(--spacing--2xs);
	width: 100%;
	min-width: 0;
	padding: var(--spacing--2xs) 0;
	border: none;
	background: none;
	color: var(--text-color);
	font: inherit;
	font-size: var(--font-size--sm);
	line-height: var(--line-height--md);
	text-align: left;
	cursor: pointer;

	&:focus-visible {
		outline: var(--focus--border-width, 2px) solid var(--focus--border-color, currentColor);
		outline-offset: var(--spacing--5xs);
		border-radius: var(--radius--sm);
	}

	&:hover .preview,
	&:focus-visible .preview {
		visibility: visible;
	}
}

.icon {
	display: inline-flex;
	flex-shrink: 0;
}

/* Takes all free width; an ellipsis only when the text really overflows. */
.label {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

/* Same right edge on every row. */
.affordance {
	display: inline-flex;
	align-items: center;
	gap: var(--spacing--4xs);
	flex-shrink: 0;
	color: var(--text-color--subtle);
	font-size: var(--font-size--xs);
}

.preview {
	visibility: hidden;
}

.content {
	padding-bottom: var(--spacing--xs);
}
</style>

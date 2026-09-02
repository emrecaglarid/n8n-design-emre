<script setup lang="ts">
import { computed, ref } from 'vue';

import type { VerdictPanelOutput, VerdictPanelOutputKind } from './verdictPanel.types';

/**
 * AI Trust prototype: the output as an editing surface. Correcting is the
 * primary gesture (Model A'), so the text is a textarea from the first frame.
 * Once the text differs from what the run produced, the original sits behind it
 * as a faded card — one click puts it back, so a chip's rewrite is never a
 * one-way door.
 */
const props = withDefaults(
	defineProps<{
		original?: string;
		meta?: VerdictPanelOutput['meta'];
		kind: VerdictPanelOutputKind;
		/** Selecting text scopes a note to it; off when the annotation axis is off */
		canScope: boolean;
		readonly?: boolean;
	}>(),
	{ original: undefined, meta: undefined, readonly: false },
);

const text = defineModel<string>('text', { required: true });

const emit = defineEmits<{
	select: [span: string];
	revert: [];
}>();

const textarea = ref<HTMLTextAreaElement | null>(null);

const showOriginal = computed(
	() => props.original !== undefined && props.original.trim() !== text.value.trim(),
);

const originalPreview = computed(() => (props.original ?? '').replace(/\s+/g, ' ').trim());

function onSelect() {
	if (!props.canScope || props.readonly) return;
	const el = textarea.value;
	if (!el) return;
	const selected = text.value.slice(el.selectionStart, el.selectionEnd).trim();
	// A caret, or a stray drag, is not a scope.
	if (selected.length < 2) return;
	emit('select', selected);
}

/** The selection *is* the scope, so a live range would immediately re-arm it. */
function clearSelection() {
	const el = textarea.value;
	if (el) el.setSelectionRange(el.selectionEnd, el.selectionEnd);
}

defineExpose({ clearSelection });
</script>

<template>
	<div :class="$style.stack" data-test-id="editable-output-stack">
		<button
			v-if="showOriginal"
			:class="$style.original"
			type="button"
			title="Put the original back"
			data-test-id="editable-output-original"
			@click="emit('revert')"
		>
			<span :class="$style.originalLabel">Original</span>
			<span :class="$style.originalText">{{ originalPreview }}</span>
		</button>

		<div :class="[$style.box, showOriginal && $style.boxRaised]">
			<div v-if="kind === 'email' && meta" :class="$style.meta">
				<span v-if="meta.to"><b>To:</b> {{ meta.to }}</span>
				<span v-if="meta.from"><b>From:</b> {{ meta.from }}</span>
				<span v-if="meta.subject"><b>Subject:</b> {{ meta.subject }}</span>
			</div>
			<div v-else-if="kind === 'slack' && meta?.channel" :class="$style.meta">
				<span
					><b>#{{ meta.channel.replace(/^#/, '') }}</b></span
				>
			</div>
			<textarea
				ref="textarea"
				v-model="text"
				:class="$style.editable"
				:readonly="readonly"
				rows="6"
				data-test-id="editable-output-text"
				@select="onSelect"
				@mouseup="onSelect"
				@keyup="onSelect"
			/>
		</div>
	</div>
</template>

<style lang="scss" module>
.stack {
	position: relative;
	display: flex;
	flex-direction: column;
}

/* The run's own text, tucked behind the edited copy: one line, faded, clickable */
.original {
	display: flex;
	align-items: baseline;
	gap: var(--spacing--3xs);
	margin: 0 var(--spacing--2xs) -10px;
	padding: var(--spacing--3xs) var(--spacing--xs) 14px;
	border: var(--border);
	border-radius: var(--radius);
	background: var(--color--background);
	color: var(--color--text--tint-1);
	font-size: var(--font-size--3xs);
	text-align: left;
	opacity: 0.6;
	cursor: pointer;
	overflow: hidden;

	&:hover {
		opacity: 0.9;
	}
}

.originalLabel {
	flex-shrink: 0;
	font-weight: var(--font-weight--bold);
	letter-spacing: 0.04em;
	text-transform: uppercase;
	font-size: 9px;
}

.originalText {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.box {
	position: relative;
	display: flex;
	flex-direction: column;
	border: var(--border);
	border-radius: var(--radius);
	background: var(--color--background--light-3, #fff);
	overflow: hidden;
}

.boxRaised {
	box-shadow: 0 -2px 8px rgba(0, 0, 0, 0.06);
}

.meta {
	display: flex;
	flex-direction: column;
	gap: 2px;
	padding: var(--spacing--2xs) var(--spacing--xs);
	border-bottom: var(--border);
	font-size: var(--font-size--2xs);
	color: var(--color--text);
}

.editable {
	padding: var(--spacing--2xs) var(--spacing--xs);
	border: none;
	background: transparent;
	font-family: var(--font-family);
	font-size: var(--font-size--xs);
	color: var(--color--text);
	line-height: 1.5;
	resize: vertical;
	max-height: 260px;

	&:focus {
		outline: none;
	}

	&::selection {
		background: var(--color--primary--tint-2, #fde7df);
		color: var(--color--text);
	}
}
</style>

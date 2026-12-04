<script setup lang="ts">
/**
 * The shared Before and After layout of the twin details: two columns of the
 * same height and one Changes or Full text control. The instructions show as
 * plain boxes with the control next to their heading. The replies show as
 * agent chat bubbles with the control on the labels row.
 */
import { computed } from 'vue';
import { N8nSegmentControl, N8nText, type SegmentOption } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';

export type TwinCompareMode = 'changes' | 'full';

const props = defineProps<{
	/** `<testId>-before`, `<testId>-after` and `<testId>-mode` go on the parts. */
	testId: string;
	/** Agent chat bubbles instead of plain boxes. */
	bubbles?: boolean;
}>();

const mode = defineModel<TwinCompareMode>('mode', { default: 'changes' });

const i18n = useI18n();

const modeOptions = computed<Array<SegmentOption<TwinCompareMode>>>(() => [
	{ label: i18n.baseText('agents.builder.twin.compare.changes'), value: 'changes' },
	{ label: i18n.baseText('agents.builder.twin.compare.full'), value: 'full' },
]);
</script>

<template>
	<section :class="$style.block" :data-testid="props.testId">
		<div :class="$style.header">
			<div :class="$style.label">
				<slot name="label" />
			</div>
			<N8nSegmentControl
				v-if="!bubbles"
				v-model="mode"
				:options="modeOptions"
				size="small"
				:class="$style.control"
				:data-testid="`${props.testId}-mode`"
			/>
		</div>

		<slot name="context" />

		<div :class="$style.columns">
			<div :class="$style.column">
				<div :class="$style.columnHeader">
					<N8nText color="text-base">
						{{ i18n.baseText('agents.builder.twin.compare.before') }}
					</N8nText>
				</div>
				<div :class="[$style.body, { [$style.bubble]: bubbles }]">
					<div :class="$style.scroll" :data-testid="`${props.testId}-before`">
						<slot name="before" :mode="mode" />
					</div>
				</div>
			</div>
			<div :class="$style.column">
				<div :class="$style.columnHeader">
					<N8nText color="text-base">
						{{ i18n.baseText('agents.builder.twin.compare.after') }}
					</N8nText>
					<N8nSegmentControl
						v-if="bubbles"
						v-model="mode"
						:options="modeOptions"
						size="small"
						:class="$style.control"
						:data-testid="`${props.testId}-mode`"
					/>
				</div>
				<div :class="[$style.body, { [$style.bubble]: bubbles }]">
					<div :class="$style.scroll" :data-testid="`${props.testId}-after`">
						<slot name="after" :mode="mode" />
					</div>
				</div>
			</div>
		</div>

		<slot name="footer" />
	</section>
</template>

<style lang="scss" module>
.block {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--md);
	min-width: 0;
}

// Wraps the control under the label when the card gets narrow.
.header {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: var(--spacing--2xs) var(--spacing--sm);
}

.label {
	display: flex;
	align-items: center;
	gap: var(--spacing--2xs);
	min-width: 0;
}

.control {
	flex-shrink: 0;
	margin-inline-start: auto;
}

// Each column spans two rows of the parent grid, so the labels share one row
// and the bodies share the next, even when only one label has the control.
.columns {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
	gap: var(--spacing--2xs) var(--spacing--sm);
}

.column {
	display: grid;
	grid-row: span 2;
	grid-template-rows: subgrid;
	min-width: 0;
}

.columnHeader {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: var(--spacing--2xs);
	min-width: 0;
}

// Fits the text, and both columns share the taller one's height through the
// grid row. Changes and Full text hold the same words, so the toggle barely
// moves anything. A cap keeps very long text from pushing the actions away.
.body {
	position: relative;
	display: flex;
	min-height: 0;
	border-radius: var(--radius);
	background-color: var(--background--subtle);
	color: var(--text-color);
}

.scroll {
	flex: 1;
	max-height: 20rem;
	padding: var(--spacing--xs) var(--spacing--sm);
	overflow-y: auto;
}

// An agent reply: the tail sits at the bottom left, outside the scroll area.
.bubble {
	margin-block-end: var(--spacing--2xs);
	border-radius: var(--radius--sm);

	&::after {
		content: '';
		position: absolute;
		inset-block-start: 100%;
		inset-inline-start: var(--spacing--sm);
		width: var(--spacing--xs);
		height: var(--spacing--2xs);
		background-color: inherit;
		clip-path: polygon(0 0, 100% 0, 0 100%);
	}
}
</style>

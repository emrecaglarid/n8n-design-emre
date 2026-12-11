<script setup lang="ts">
/**
 * The models of the Improve tab as rows, with the metrics as columns: "At launch" (muted, for the
 * story), the model of now, our suggestion, and every model the builder tried. Each cell shows the
 * value and, under it, how it moved against now. A row that alone wins a metric says so next to
 * its name, in plain text.
 *
 * The rows are a radio group: a click on a row, or the arrow keys, select it, and the selected row
 * carries the purple tint. The model name opens the model's page. A model that still replays its
 * examples keeps its cells blank, with the run tile of Play all under it, and fills in when done.
 */
import { N8nIconButton, N8nText } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';
import { computed, useId } from 'vue';

import AgentRunTile from '@/features/agents/components/runs/AgentRunTile.vue';
import type {
	AgentRunLineData,
	AgentRunPhase,
} from '@/features/agents/components/runs/agentRunTile.types';
import {
	formatChatCost,
	formatChatTime,
	type LandingDelta,
	type LandingValue,
	type ModelCell,
} from '@/features/agents/utils/quality-landing';

export interface ModelTableRow {
	id: string;
	/** `launch` is history and cannot be selected. */
	kind: 'launch' | 'now' | 'model';
	name: string;
	/** A small label after the name: "Now", "Suggested". */
	tag?: string;
	/** The metrics this row alone wins: "Cheapest, Fastest". */
	wins?: string;
	/** Empty while the model still replays its examples. */
	cells: ModelCell[];
	openable?: boolean;
	removable?: boolean;
	/** The model replays its examples: a short note in place of its wins. */
	running?: string;
	/** The run tile under the row, while the model replays its examples. */
	run?: {
		open: boolean;
		title: string;
		phase: AgentRunPhase;
		lines: AgentRunLineData[];
		focusLineId?: string;
		startedAt?: number;
	};
}

const props = defineProps<{
	rows: ModelTableRow[];
	selectedId: string;
	/** The accessible name of the table. */
	tableLabel: string;
}>();

const emit = defineEmits<{
	select: [id: string];
	open: [id: string];
	remove: [id: string];
}>();

const i18n = useI18n();
const group = useId();

const METRICS = [
	{ id: 'goals', key: 'agentQuality.landing.metric.goals' },
	{ id: 'cost', key: 'agentQuality.landing.metric.cost' },
	{ id: 'time', key: 'agentQuality.landing.metric.time' },
] as const;

const selectable = (row: ModelTableRow) => row.kind !== 'launch' && !row.running;

function select(row: ModelTableRow) {
	if (selectable(row)) emit('select', row.id);
}

/** Each row with one slot per metric column. A slot is empty while the model replays. */
const tableRows = computed(() =>
	props.rows.map((row) => ({
		...row,
		slots: METRICS.map((metric) => ({
			id: metric.id,
			cell: row.cells.find((cell) => cell.id === metric.id),
		})),
	})),
);

function formatValue(value: LandingValue): string {
	if (value.goals) {
		return i18n.baseText('agentQuality.landing.goals', {
			interpolate: { reached: String(value.goals.reached), total: String(value.goals.total) },
		});
	}
	if (value.usd !== undefined) return formatChatCost(value.usd);
	if (value.ms !== undefined) return formatChatTime(value.ms);
	return '';
}

function formatDelta(delta: LandingDelta | null): string {
	if (!delta) return '';
	switch (delta.kind) {
		case 'percent':
			return i18n.baseText(
				delta.direction === 'down' ? 'agentQuality.landing.down' : 'agentQuality.landing.up',
				{ interpolate: { percent: String(delta.percent) } },
			);
		case 'goals':
			return i18n.baseText(
				delta.direction === 'fewer' ? 'agentQuality.landing.fewer' : 'agentQuality.landing.more',
				{ interpolate: { count: String(delta.count) } },
			);
		case 'stopped':
			return i18n.baseText('agentQuality.landing.stoppedToday', {
				interpolate: { count: String(delta.count) },
			});
		case 'same':
			return i18n.baseText('agentQuality.landing.same');
	}
}

const isSelected = (row: ModelTableRow) => row.id === props.selectedId;
</script>

<template>
	<div :class="$style.wrap">
		<div :class="$style.table" role="table" :aria-label="tableLabel">
			<div role="row" :class="[$style.row, $style.headRow]">
				<N8nText role="columnheader" step="2xs" color="text-light" :class="$style.head">{{
					i18n.baseText('agentQuality.models.model')
				}}</N8nText>
				<N8nText
					v-for="metric in METRICS"
					:key="metric.id"
					role="columnheader"
					step="2xs"
					color="text-light"
					:class="$style.head"
					>{{ i18n.baseText(metric.key) }}</N8nText
				>
				<span :class="$style.head" aria-hidden="true" />
			</div>
			<TransitionGroup
				tag="div"
				role="rowgroup"
				:class="$style.body"
				:enter-from-class="$style.itemHidden"
				:leave-to-class="$style.itemHidden"
				:enter-active-class="$style.itemEnter"
				:leave-active-class="$style.itemLeave"
			>
				<div
					v-for="row in tableRows"
					:key="row.id"
					:class="$style.item"
					:data-test-id="`agent-quality-model-${row.id}`"
				>
					<div :class="$style.clip">
						<div
							role="row"
							:class="[
								$style.row,
								$style.modelRow,
								{
									[$style.launch]: row.kind === 'launch',
									[$style.selectable]: selectable(row),
									[$style.selected]: isSelected(row),
								},
							]"
							data-test-id="agent-quality-model-row"
							:data-selected="isSelected(row) ? 'true' : undefined"
							@click="select(row)"
						>
							<span role="rowheader" :class="[$style.cell, $style.nameCell]">
								<!-- A real radio per row: Tab reaches the group, the arrow keys move in it. -->
								<input
									v-if="selectable(row)"
									type="radio"
									:name="group"
									:class="$style.radio"
									:checked="isSelected(row)"
									:aria-label="
										i18n.baseText('agentQuality.models.select', {
											interpolate: { model: row.name },
										})
									"
									data-test-id="agent-quality-model-radio"
									@change="select(row)"
									@click.stop
								/>
								<span :class="$style.name">
									<button
										v-if="row.openable"
										type="button"
										:class="$style.nameButton"
										data-test-id="agent-quality-model-open"
										@click.stop="emit('open', row.id)"
									>
										<N8nText step="sm" bold color="text-dark">{{ row.name }}</N8nText>
									</button>
									<N8nText
										v-else
										step="sm"
										:bold="row.kind !== 'launch'"
										:color="row.kind === 'launch' ? 'text-light' : 'text-dark'"
										>{{ row.name }}</N8nText
									>
									<N8nText
										v-if="row.tag"
										step="xs"
										color="text-light"
										data-test-id="agent-quality-model-tag"
										>{{ row.tag }}</N8nText
									>
									<N8nText
										v-if="row.running"
										step="xs"
										color="text-light"
										data-test-id="agent-quality-model-running"
										>{{ row.running }}</N8nText
									>
									<N8nText
										v-else-if="row.wins"
										step="xs"
										color="text-base"
										data-test-id="agent-quality-model-wins"
										>{{ row.wins }}</N8nText
									>
								</span>
							</span>
							<span
								v-for="slot in row.slots"
								:key="slot.id"
								role="cell"
								:class="$style.cell"
								:data-metric="slot.id"
							>
								<Transition
									:enter-from-class="$style.valueHidden"
									:enter-active-class="$style.valueEnter"
								>
									<span v-if="slot.cell" :class="$style.stack">
										<N8nText
											step="sm"
											:color="row.kind === 'launch' ? 'text-light' : 'text-dark'"
											:class="$style.number"
											>{{ formatValue(slot.cell.value) }}</N8nText
										>
										<N8nText
											v-if="slot.cell.delta"
											step="2xs"
											:class="[$style.number, $style[slot.cell.tone]]"
											data-test-id="agent-quality-model-delta"
											>{{ formatDelta(slot.cell.delta) }}</N8nText
										>
									</span>
								</Transition>
							</span>
							<span role="cell" :class="[$style.cell, $style.actions]">
								<N8nIconButton
									v-if="row.removable"
									variant="ghost"
									size="small"
									icon="x"
									:class="$style.remove"
									:aria-label="
										i18n.baseText('agentQuality.models.remove', {
											interpolate: { model: row.name },
										})
									"
									data-test-id="agent-quality-model-remove"
									@click.stop="emit('remove', row.id)"
								/>
							</span>
						</div>
						<!-- While the model replays, the run tile of Play all opens under its row. -->
						<div
							v-if="row.run"
							:class="[$style.runCard, { [$style.runCardOpen]: row.run.open }]"
							:inert="!row.run.open"
							:aria-hidden="row.run.open ? undefined : 'true'"
							data-test-id="agent-quality-model-run"
							:data-open="row.run.open ? 'true' : 'false'"
						>
							<div :class="$style.runClip">
								<div :class="$style.runInset">
									<AgentRunTile
										:title="row.run.title"
										:phase="row.run.phase"
										:lines="row.run.lines"
										:focus-line-id="row.run.focusLineId"
										:started-at="row.run.startedAt"
									/>
								</div>
							</div>
						</div>
					</div>
				</div>
			</TransitionGroup>
		</div>
	</div>
</template>

<style module lang="scss">
$row-line: var(--border-width) solid var(--border-color--subtle);
$tint-edge: color-mix(in srgb, var(--assistant--color--highlight-1) 24%, transparent);

// The table sizes to the panel, so the name column gives way first in a narrow panel.
.wrap {
	container: quality-models / inline-size;
}

.table {
	--quality-models--columns: minmax(9rem, 1.6fr) repeat(3, minmax(0, 1fr)) var(--height--md);

	display: grid;
	grid-template-columns: var(--quality-models--columns);
}

.body {
	display: grid;
	grid-column: 1 / -1;
	grid-template-columns: subgrid;
}

.row {
	position: relative;
	display: grid;
	grid-column: 1 / -1;
	grid-template-columns: subgrid;
	align-items: center;
}

.head {
	padding: var(--spacing--2xs) var(--spacing--xs);
}

// An item is a one-track grid, so a row that comes or goes can ease its height from 0fr to 1fr.
.item {
	display: grid;
	grid-column: 1 / -1;
	grid-template-rows: 1fr;
	border-top: $row-line;
}

.clip {
	display: grid;
	grid-column: 1 / -1;
	grid-template-columns: var(--quality-models--columns);
	min-height: 0;
	overflow: hidden;
}

.itemEnter {
	transition:
		grid-template-rows var(--duration--snappy) var(--easing--ease-out-quint),
		opacity var(--duration--snappy) var(--easing--ease-out-quint);
}

.itemLeave {
	transition:
		grid-template-rows 150ms var(--easing--ease-out-quint),
		opacity 150ms var(--easing--ease-out-quint);
}

.itemHidden {
	grid-template-rows: 0fr;
	opacity: 0;
}

.modelRow {
	min-height: var(--height--2xl);
	border-radius: var(--radius--sm);
	isolation: isolate;

	// The tint of the selected row, a gradient that runs across it. It fades in and out.
	&::before {
		content: '';
		position: absolute;
		z-index: -1;
		inset: 0;
		border: var(--border-width) solid $tint-edge;
		border-radius: inherit;
		background: linear-gradient(
			to right,
			color-mix(in srgb, var(--assistant--color--highlight-1) 9%, transparent),
			color-mix(in srgb, var(--assistant--color--highlight-1) 2%, transparent)
		);
		opacity: 0;
		transition: opacity 150ms ease-out;
		pointer-events: none;
	}
}

.selectable {
	cursor: pointer;

	@media (hover: hover) and (pointer: fine) {
		&:not(.selected):hover {
			background-color: var(--background--hover);
		}
	}

	&:has(.radio:focus-visible) {
		outline: var(--focus--border-width) solid var(--focus--border-color);
		outline-offset: calc(-1 * var(--focus--border-width));
	}
}

.selected::before {
	opacity: 1;
}

.cell {
	display: flex;
	align-items: center;
	min-width: 0;
	padding: var(--spacing--xs);
}

.nameCell {
	gap: var(--spacing--2xs);
}

// The radio stays in the tab order and the accessibility tree; the row's tint shows its state.
.radio {
	position: absolute;
	width: 1px;
	height: 1px;
	margin: 0;
	opacity: 0;
	pointer-events: none;
}

.name {
	display: inline-flex;
	flex-wrap: wrap;
	align-items: baseline;
	column-gap: var(--spacing--2xs);
	min-width: 0;
}

.nameButton {
	padding: 0;
	border: none;
	background: none;
	font: inherit;
	text-align: start;
	cursor: pointer;

	@media (hover: hover) and (pointer: fine) {
		&:hover {
			text-decoration: none;
			opacity: 0.8;
		}
	}

	&:focus-visible {
		border-radius: var(--radius--xs);
		outline: var(--focus--border-width) solid var(--focus--border-color);
		outline-offset: 2px;
	}
}

.stack {
	display: flex;
	flex-direction: column;
	min-width: 0;
}

.number {
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
}

// A value that arrives when a replay ends fades in.
.valueEnter {
	transition: opacity 200ms ease-out;
}

.valueHidden {
	opacity: 0;
}

.better {
	color: var(--text-color--success);
}

.worse {
	color: var(--text-color--danger);
}

.same {
	color: var(--text-color--subtle);
}

.actions {
	justify-content: flex-end;
	padding-inline: 0 var(--spacing--4xs);
}

// The remove button shows on hover and on focus. Without hover, it always shows.
.remove {
	opacity: 0;
	transition: opacity 100ms ease-out;

	@media (hover: none) {
		opacity: 1;
	}
}

.modelRow:hover .remove,
.modelRow:focus-within .remove {
	opacity: 1;
}

// While a model replays, its run tile opens under the row, and closes the same way after.
.runCard {
	display: grid;
	grid-column: 1 / -1;
	grid-template-rows: 0fr;
	opacity: 0;
	transition:
		grid-template-rows var(--duration--snappy) var(--easing--ease-out-quint),
		opacity var(--duration--snappy) var(--easing--ease-out-quint);
}

.runCardOpen {
	grid-template-rows: 1fr;
	opacity: 1;
}

.runClip {
	min-height: 0;
	overflow: hidden;
}

.runInset {
	padding: 0 var(--spacing--xs) var(--spacing--sm);
}

// Reduced motion keeps the fades, which are opacity only, and drops the height change.
@media (prefers-reduced-motion: reduce) {
	.itemEnter,
	.itemLeave,
	.runCard {
		transition: opacity 150ms ease-out;
	}
}

@container quality-models (width < 34rem) {
	.table {
		--quality-models--columns: minmax(7rem, 1.2fr) repeat(3, minmax(0, 1fr)) var(--height--md);
	}

	.cell {
		padding-inline: var(--spacing--4xs);
	}
}
</style>

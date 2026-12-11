<script setup lang="ts">
/**
 * The models of the Improve tab as rows, with the metrics as columns, in one card. "At launch"
 * and "Now" come first. Our suggestion and the models the builder tried follow on a light purple
 * tint, and a plain row at the end adds another model. Every row runs from edge to edge of the card.
 *
 * The first column carries the role of a row in bold ("Now", "Suggestion", "Tried"), with the
 * model under it in secondary text. Each cell shows the value and, under it, how it moved against
 * now. `wins` marks the best value of a metric with a quiet weight.
 *
 * The rows are one radio group: a click on a row, or the arrow keys, select it. The selected row
 * carries a stronger tint and grows a second line: a sentence on the switch, Apply to draft and
 * View details.
 */
import { N8nButton, N8nDropdownMenu, N8nIcon, N8nIconButton, N8nText } from '@n8n/design-system';
import type { DropdownMenuItemProps } from '@n8n/design-system';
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
	type LandingMetricId,
	type LandingValue,
	type ModelCell,
} from '@/features/agents/utils/quality-landing';

export interface ModelTableRow {
	id: string;
	group: 'baseline' | 'suggestions';
	/** `launch` is history and cannot be selected. */
	kind: 'launch' | 'now' | 'model';
	/** The role of the row, in bold: "Now", "Suggestion", "Tried". */
	label: string;
	/** The model, in secondary text under the label. */
	model?: string;
	/** Empty while the model still replays its examples. */
	cells: ModelCell[];
	/** The metrics where this row has the best value. Their values carry a quiet weight. */
	wins?: LandingMetricId[];
	/** One sentence on the switch, on the second line of the selected row. */
	summary?: string;
	/** The model opens the model's page. */
	openable?: boolean;
	removable?: boolean;
	/** The model replays its examples: a short note under the label. */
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

export interface TryModelOption {
	value: string;
	label: string;
}

const props = defineProps<{
	rows: ModelTableRow[];
	selectedId: string;
	/** The accessible name of the table. */
	tableLabel: string;
	/** The models you can still try. The empty row hides when there are none. */
	tryOptions: TryModelOption[];
	/** An example stopped reaching its goal: the row of now leads to it. */
	needsYou?: boolean;
}>();

const emit = defineEmits<{
	select: [id: string];
	open: [id: string];
	remove: [id: string];
	apply: [];
	tryModel: [value: string];
	openConversation: [];
}>();

const i18n = useI18n();
const group = useId();

const METRICS = [
	{ id: 'goals', key: 'agentQuality.landing.metric.goals' },
	{ id: 'cost', key: 'agentQuality.landing.metric.cost' },
	{ id: 'time', key: 'agentQuality.landing.metric.time' },
] as const;

const PARTS = ['baseline', 'suggestions'] as const;

const selectable = (row: ModelTableRow) => row.kind !== 'launch' && !row.running;
const isSelected = (row: ModelTableRow) => row.id === props.selectedId;
/** A finished model row can be applied, from the second line that it grows when selected. */
const canApply = (row: ModelTableRow) => row.kind === 'model' && !row.running;
/** The row of now grows a second line only to lead to the example that stopped. */
const hasDetail = (row: ModelTableRow) => canApply(row) || (row.kind === 'now' && props.needsYou);

function select(row: ModelTableRow) {
	if (selectable(row)) emit('select', row.id);
}

/** Each row with one slot per metric column. A slot is empty while the model replays. */
const withSlots = (row: ModelTableRow) => ({
	...row,
	slots: METRICS.map((metric) => ({
		id: metric.id,
		cell: row.cells.find((cell) => cell.id === metric.id),
	})),
});

const baseline = computed(() =>
	props.rows.filter((row) => row.group === 'baseline').map(withSlots),
);
const suggestions = computed(() =>
	props.rows.filter((row) => row.group === 'suggestions').map(withSlots),
);

const tryItems = computed<Array<DropdownMenuItemProps<string>>>(() =>
	props.tryOptions.map((option) => ({ id: option.value, label: option.label })),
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
</script>

<template>
	<div :class="$style.wrap">
		<div
			:class="$style.table"
			role="table"
			:aria-label="tableLabel"
			data-test-id="agent-quality-model-table"
		>
			<div role="row" :class="[$style.row, $style.headRow]">
				<span role="columnheader" :class="$style.head" />
				<N8nText
					v-for="metric in METRICS"
					:key="metric.id"
					role="columnheader"
					step="2xs"
					color="text-light"
					:class="$style.head"
					>{{ i18n.baseText(metric.key) }}</N8nText
				>
			</div>

			<div :class="$style.groups">
				<template v-for="part in PARTS" :key="part">
					<TransitionGroup
						tag="div"
						role="rowgroup"
						:class="[$style.group, $style[part]]"
						:data-test-id="`agent-quality-model-group-${part}`"
						:enter-from-class="$style.itemHidden"
						:leave-to-class="$style.itemHidden"
						:enter-active-class="$style.itemEnter"
						:leave-active-class="$style.itemLeave"
					>
						<div
							v-for="row in part === 'baseline' ? baseline : suggestions"
							:key="row.id"
							:class="$style.item"
							:data-test-id="`agent-quality-model-${row.id}`"
						>
							<div :class="[$style.clip, { [$style.clipSelected]: isSelected(row) }]">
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
									:data-kind="row.kind"
									:data-selected="isSelected(row) ? 'true' : undefined"
									@click="select(row)"
								>
									<span role="rowheader" :class="[$style.cell, $style.labelCell]">
										<!-- A real radio per row: Tab reaches the group, the arrow keys move in it. -->
										<input
											v-if="selectable(row)"
											type="radio"
											:name="group"
											:class="$style.radio"
											:checked="isSelected(row)"
											:aria-label="
												i18n.baseText('agentQuality.models.select', {
													interpolate: { model: row.model ?? row.label },
												})
											"
											data-test-id="agent-quality-model-radio"
											@change="select(row)"
											@click.stop
										/>
										<N8nText
											step="sm"
											bold
											:color="row.kind === 'launch' ? 'text-base' : 'text-dark'"
											data-test-id="agent-quality-model-label"
											>{{ row.label }}</N8nText
										>
										<button
											v-if="row.model && row.openable"
											type="button"
											:class="$style.modelButton"
											data-test-id="agent-quality-model-open"
											@click.stop="emit('open', row.id)"
										>
											<N8nText step="xs" color="text-light">{{ row.model }}</N8nText>
										</button>
										<N8nText
											v-else-if="row.model"
											step="xs"
											color="text-light"
											data-test-id="agent-quality-model-name"
											>{{ row.model }}</N8nText
										>
										<N8nText
											v-if="row.running"
											step="xs"
											color="text-light"
											data-test-id="agent-quality-model-running"
											>{{ row.running }}</N8nText
										>
									</span>
									<span
										v-for="(slot, index) in row.slots"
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
													:color="row.kind === 'launch' ? 'text-base' : 'text-dark'"
													:class="[
														$style.number,
														{ [$style.win]: row.wins?.includes(slot.cell.id) },
													]"
													:data-win="row.wins?.includes(slot.cell.id) ? 'true' : undefined"
													data-test-id="agent-quality-model-value"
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
										<N8nIconButton
											v-if="row.removable && index === row.slots.length - 1"
											variant="ghost"
											size="small"
											icon="x"
											:class="$style.remove"
											:aria-label="
												i18n.baseText('agentQuality.models.remove', {
													interpolate: { model: row.model ?? row.label },
												})
											"
											data-test-id="agent-quality-model-remove"
											@click.stop="emit('remove', row.id)"
										/>
									</span>
								</div>
								<!-- The selected row grows a second line across the row, as an accordion. -->
								<div
									v-if="hasDetail(row)"
									:class="[$style.detail, { [$style.detailOpen]: isSelected(row) }]"
									:inert="!isSelected(row)"
									:aria-hidden="isSelected(row) ? undefined : 'true'"
									data-test-id="agent-quality-model-detail"
									:data-open="isSelected(row) ? 'true' : 'false'"
								>
									<div :class="$style.detailClip">
										<div :class="$style.detailLine">
											<N8nText
												step="sm"
												color="text-base"
												data-test-id="agent-quality-model-summary"
												>{{
													row.kind === 'now'
														? i18n.baseText('agentQuality.models.needsYou')
														: row.summary
												}}</N8nText
											>
											<span :class="$style.detailActions">
												<N8nButton
													v-if="row.kind === 'now'"
													variant="outline"
													size="small"
													data-test-id="agent-quality-open-conversation"
													@click.stop="emit('openConversation')"
													>{{ i18n.baseText('agentQuality.landing.openConversation') }}</N8nButton
												>
												<template v-else>
													<N8nButton
														variant="outline"
														size="small"
														:aria-label="
															i18n.baseText('agentQuality.models.detailsLabel', {
																interpolate: { model: row.model ?? row.label },
															})
														"
														data-test-id="agent-quality-model-details"
														@click.stop="emit('open', row.id)"
														>{{ i18n.baseText('agentQuality.models.details') }}</N8nButton
													>
													<N8nButton
														variant="solid"
														size="small"
														:aria-label="
															i18n.baseText('agentQuality.models.applyLabel', {
																interpolate: { model: row.model ?? row.label },
															})
														"
														data-test-id="agent-quality-use"
														@click.stop="emit('apply')"
														>{{ i18n.baseText('agentQuality.landing.apply') }}</N8nButton
													>
												</template>
											</span>
										</div>
									</div>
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

						<!-- The last row of the suggestions: a plain row that adds a model to try. -->
						<div
							v-if="part === 'suggestions' && tryItems.length"
							key="try-another"
							role="row"
							:class="[$style.item, $style.tryItem]"
						>
							<span role="cell" :class="$style.tryCell">
								<N8nDropdownMenu
									:items="tryItems"
									placement="bottom-start"
									data-test-id="agent-quality-try-model"
									@select="emit('tryModel', $event)"
								>
									<template #trigger>
										<button
											type="button"
											:class="$style.tryRow"
											data-test-id="agent-quality-try-another"
										>
											<N8nIcon icon="plus" size="small" />
											<N8nText step="sm" color="text-base">{{
												i18n.baseText('agentQuality.models.tryAnother')
											}}</N8nText>
										</button>
									</template>
								</N8nDropdownMenu>
							</span>
						</div>
					</TransitionGroup>
				</template>
			</div>
		</div>
	</div>
</template>

<style module lang="scss">
$row-line: var(--border-width) solid var(--border-color--subtle);
$tint: var(--assistant--color--highlight-1);

// The table sizes to the panel, so the label column gives way first in a narrow panel.
.wrap {
	container: quality-models / inline-size;
}

// One grid for the header and both groups, so every column lines up from group to group.
.table {
	--quality-models--columns: minmax(10rem, 1.8fr) repeat(3, minmax(0, 1fr));

	display: grid;
	grid-template-columns: var(--quality-models--columns);
}

.groups,
.group,
.row,
.item,
.clip {
	display: grid;
	grid-column: 1 / -1;
	grid-template-columns: subgrid;
}

// One white card, as the Sessions list. The rows run from edge to edge, and the card clips their
// tint at its corners.
.groups {
	overflow: hidden;
	border-radius: calc(var(--radius) + var(--spacing--5xs));
	outline: var(--border);
	background-color: var(--background--surface);
	box-shadow: var(--shadow--xs);
}

// The suggestions share a light purple tint, so they read as one group under now.
.suggestions {
	border-top: $row-line;
	background-color: color-mix(in srgb, #{$tint} 2.5%, transparent);
}

.row {
	position: relative;
	align-items: center;
}

.head {
	padding: var(--spacing--2xs) var(--spacing--xs);
}

// An item is a one-track grid, so a row that comes or goes can ease its height from 0fr to 1fr.
.item {
	grid-template-rows: 1fr;

	& + & {
		border-top: $row-line;
	}
}

.clip {
	position: relative;
	min-height: 0;
	overflow: hidden;
	isolation: isolate;

	// The tint of the selected row, over the row and its second line. It fades in and out.
	&::before {
		content: '';
		position: absolute;
		z-index: -1;
		inset: 0;
		background: linear-gradient(
			to right,
			color-mix(in srgb, #{$tint} 8%, transparent),
			color-mix(in srgb, #{$tint} 3%, transparent)
		);
		opacity: 0;
		transition: opacity 150ms ease-out;
		pointer-events: none;
	}
}

.clipSelected::before {
	opacity: 1;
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
	min-height: var(--height--3xl);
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

.cell {
	display: flex;
	align-items: center;
	min-width: 0;
	padding: var(--spacing--xs);
}

// The role in bold, and the model under it. It starts on the same edge as the second line of the
// selected row.
.labelCell {
	padding-inline-start: var(--spacing--sm);
	flex-direction: column;
	align-items: flex-start;
	justify-content: center;
	gap: var(--spacing--5xs);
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

.modelButton {
	padding: 0;
	border: none;
	background: none;
	font: inherit;
	text-align: start;
	cursor: pointer;

	@media (hover: hover) and (pointer: fine) {
		&:hover > * {
			color: var(--text-color);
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

// The best value of a metric among the suggestions: a quiet weight, no color or badge.
.win {
	font-weight: var(--font-weight--bold);
}

// A value that arrives when a replay ends fades in.
.valueEnter {
	transition: opacity var(--duration--snappy) ease-out;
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

// The remove button sits at the end of the last cell. It shows on hover and on focus. Without
// hover, it always shows.
.remove {
	margin-inline-start: auto;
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

// The second line of the selected row opens as an accordion, and closes the same way.
.detail {
	display: grid;
	grid-column: 1 / -1;
	grid-template-rows: 0fr;
	opacity: 0;
	transition:
		grid-template-rows var(--duration--snappy) var(--easing--ease-out-quint),
		opacity var(--duration--snappy) var(--easing--ease-out-quint);
}

.detailOpen {
	grid-template-rows: 1fr;
	opacity: 1;
}

.detailClip {
	min-height: 0;
	overflow: hidden;
}

.detailLine {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: var(--spacing--2xs) var(--spacing--sm);
	padding: 0 var(--spacing--sm) var(--spacing--xs);
}

.detailActions {
	display: flex;
	gap: var(--spacing--2xs);
	margin-inline-start: auto;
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

// The row that adds a model: a plain row on white under the divider, as wide as the card.
.tryItem {
	background-color: var(--background--surface);
}

.tryCell {
	display: flex;
	grid-column: 1 / -1;
}

.tryRow {
	display: flex;
	flex: 1;
	align-items: center;
	gap: var(--spacing--2xs);
	min-height: var(--height--2xl);
	padding-inline: var(--spacing--sm);
	border: none;
	background: none;
	color: var(--text-color--subtle);
	font: inherit;
	cursor: pointer;
	transition: background-color 100ms ease;

	@media (hover: hover) and (pointer: fine) {
		&:hover {
			background-color: var(--background--hover);
		}
	}

	&:focus-visible {
		outline: var(--focus--border-width) solid var(--focus--border-color);
		outline-offset: calc(-1 * var(--focus--border-width));
	}
}

// Reduced motion keeps the fades, which are opacity only, and drops the height change.
@media (prefers-reduced-motion: reduce) {
	.itemEnter,
	.itemLeave,
	.detail,
	.runCard {
		transition: opacity 150ms ease-out;
	}
}

@container quality-models (width < 34rem) {
	.table {
		--quality-models--columns: minmax(7rem, 1.2fr) repeat(3, minmax(0, 1fr));
	}

	.cell {
		padding-inline: var(--spacing--4xs);
	}
}
</style>

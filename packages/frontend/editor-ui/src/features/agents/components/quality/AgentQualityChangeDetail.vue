<script setup lang="ts">
/**
 * The page of one model swap, inside the Improve tab: what changes, why, and what it does on each
 * example. Selecting and applying stay on the rows of the Improve page.
 *
 * On each example, View opens its transcript in the side pane. Replay turns the row's model cell
 * into a lane of the run tile: the status icon, the current step and the time. When the run ends,
 * the cell shows the result again. Replay all does this on every row at once.
 *
 * GYM FAKE: the examples come from `SAMPLE_EXAMPLES`. Each example moves by the ratio of the
 * model's run, with a small spread, so the examples add up to its row. Replay plays a scripted run
 * of the example (`sampleReplaySteps`), and View shows its sample transcript.
 */
import { N8nButton, N8nIcon, N8nText } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';
import { computed, onBeforeUnmount, reactive, ref } from 'vue';

import AgentRunLine from '@/features/agents/components/runs/AgentRunLine.vue';
import type {
	AgentRunEvent,
	AgentRunLineData,
} from '@/features/agents/components/runs/agentRunTile.types';
import { formatElapsed } from '@/features/agents/components/runs/agentRunTile.utils';
import { useAgentRunSidePane } from '@/features/agents/composables/useAgentRunSidePane';
import { formatChatCost, formatChatTime } from '@/features/agents/utils/quality-landing';
import {
	SAMPLE_EXAMPLES,
	sampleReplaySteps,
	sampleTranscript,
	type SampleExample,
} from '@/features/agents/utils/qualitySample';

const props = defineProps<{
	/** The swap's name, as in the callout: "Switch to gpt-5.4-mini". */
	title: string;
	/** The model of now and the model it tries. */
	modelFrom: string;
	modelTo: string;
	/** Why it is here, in one or two plain sentences. */
	why: string;
	/** The model's cost and time per chat, as a share of now. */
	ratio: { cost: number; time: number };
	/** The examples whose goal flips with the model. */
	flips: string[];
	/** A small spread around the mean change, for each example. 1 is the mean. */
	spread: Record<string, number>;
}>();

const emit = defineEmits<{ back: [] }>();

const i18n = useI18n();
const sidePane = useAgentRunSidePane();

/** The factor for each example, so the mean of all examples moves by `ratio`. */
function spreadFactor(values: number[], spread: number[], ratio: number) {
	const total = values.reduce((sum, value) => sum + value, 0);
	const moved = values.reduce((sum, value, index) => sum + value * spread[index], 0);
	return moved ? (ratio * total) / moved : 1;
}

interface ExampleRow extends SampleExample {
	withMet: boolean;
	withCostUsd: number;
	withDurationMs: number;
	changed: boolean;
}

const examples = computed<ExampleRow[]>(() => {
	const spread = SAMPLE_EXAMPLES.map((example) => props.spread[example.id] ?? 1);
	const costFactor = spreadFactor(
		SAMPLE_EXAMPLES.map((example) => example.costUsd),
		spread,
		props.ratio.cost,
	);
	const timeFactor = spreadFactor(
		SAMPLE_EXAMPLES.map((example) => example.durationMs),
		spread,
		props.ratio.time,
	);
	return SAMPLE_EXAMPLES.map((example, index) => {
		const flips = props.flips.includes(example.id);
		const withCostUsd = example.costUsd * spread[index] * costFactor;
		const withDurationMs = example.durationMs * spread[index] * timeFactor;
		const moved = (from: number, to: number) => Math.abs(to - from) / from >= 0.05;
		return {
			...example,
			withMet: flips ? !example.met : example.met,
			withCostUsd,
			withDurationMs,
			changed:
				flips || moved(example.costUsd, withCostUsd) || moved(example.durationMs, withDurationMs),
		};
	});
});

/** View: the sample transcript of the example with this model, read-only, in the side pane. */
function view(example: ExampleRow) {
	sidePane.open({
		title: example.title,
		transcript: sampleTranscript(example.id, example.withMet),
	});
}

// ---------------------------------------------------------------------------
// Replay: each row is a lane
// ---------------------------------------------------------------------------

/** GYM FAKE: the step between two starts of Replay all, so the rows do not move in lockstep. */
const REPLAY_ALL_STAGGER_MS = 150;
/** How often the time of a running row moves on. */
const CLOCK_TICK_MS = 250;

interface LiveLane {
	line: AgentRunLineData;
	startedAt: number;
}

/** The rows that run now, with their current step. Their result waits for the run. */
const lanes = reactive<Record<string, LiveLane | undefined>>({});
const timers = new Map<string, Set<ReturnType<typeof setTimeout>>>();
const now = ref(Date.now());
let clock: ReturnType<typeof setInterval> | undefined;

function isRunning(id: string) {
	return lanes[id] !== undefined;
}

function syncClock() {
	const any = Object.values(lanes).some((lane) => lane !== undefined);
	if (any && !clock) {
		now.value = Date.now();
		clock = setInterval(() => (now.value = Date.now()), CLOCK_TICK_MS);
	} else if (!any && clock) {
		clearInterval(clock);
		clock = undefined;
	}
}

function later(id: string, ms: number, fn: () => void) {
	const own = timers.get(id) ?? new Set();
	const timer = setTimeout(() => {
		own.delete(timer);
		fn();
	}, ms);
	own.add(timer);
	timers.set(id, own);
}

function stopRun(id: string) {
	for (const timer of timers.get(id) ?? []) clearTimeout(timer);
	timers.delete(id);
	lanes[id] = undefined;
	syncClock();
}

/** The step of the lane for one event of the run, in the words of the run tile. */
function stepOf(id: string, event: AgentRunEvent): AgentRunLineData | undefined {
	const base = { id, role: 'agent' as const };
	switch (event.type) {
		case 'thinking':
			return {
				...base,
				kind: 'thinking',
				text: event.text ?? i18n.baseText('agentRunTile.line.thinking'),
			};
		case 'user':
			return { ...base, role: 'user', kind: 'user', text: event.text };
		case 'tool':
			return { ...base, kind: 'tool', text: event.text };
		case 'reply':
			return { ...base, kind: 'agent', text: event.text };
		case 'checking':
			return { ...base, kind: 'waiting', text: i18n.baseText('agentRunTile.status.checking') };
		default:
			return undefined;
	}
}

/** Plays the example in its own row: the "With this change" cell shows the live step. */
function playLane(example: ExampleRow, delayMs = 0) {
	stopRun(example.id);
	// The lane shows its first step at once, so the button turns into Stop and the row never waits blank.
	const steps = sampleReplaySteps(example.id, example.withMet);
	const first = steps.map(({ event }) => stepOf(example.id, event)).find(Boolean);
	if (first) lanes[example.id] = { line: first, startedAt: Date.now() + delayMs };
	syncClock();
	let at = delayMs;
	for (const { event, pauseMs } of steps) {
		later(example.id, at, () => {
			if (event.type === 'end') {
				stopRun(example.id);
				return;
			}
			const line = stepOf(example.id, event);
			if (!line) return;
			lanes[example.id] = { line, startedAt: lanes[example.id]?.startedAt ?? Date.now() };
			syncClock();
		});
		at += pauseMs;
	}
}

/** Replay plays the row; on a running row, the same button stops it. */
function toggleReplay(example: ExampleRow) {
	if (isRunning(example.id)) {
		stopRun(example.id);
		return;
	}
	playLane(example);
}

/** Replay all plays every row at once, each in its own lane. */
function replayAll() {
	examples.value.forEach((example, index) => playLane(example, index * REPLAY_ALL_STAGGER_MS));
}

/** The examples with their live lane, while they run. */
const rows = computed(() =>
	examples.value.map((example) => ({ ...example, lane: lanes[example.id] })),
);

function elapsedOf(lane: LiveLane) {
	return formatElapsed(Math.max(0, now.value - lane.startedAt));
}

onBeforeUnmount(() => {
	for (const id of [...timers.keys()]) stopRun(id);
	if (clock) clearInterval(clock);
});
</script>

<template>
	<div :class="$style.page" data-test-id="agent-quality-change-detail">
		<header :class="$style.header">
			<nav :aria-label="i18n.baseText('agentQuality.detail.breadcrumb')">
				<ol :class="$style.crumbs">
					<li>
						<button
							type="button"
							:class="$style.crumbLink"
							data-test-id="agent-quality-detail-back"
							@click="emit('back')"
						>
							{{ i18n.baseText('agentQuality.detail.improve') }}
						</button>
					</li>
					<li :class="$style.crumbCurrent" aria-current="page">
						<N8nIcon icon="chevron-right" size="small" :class="$style.crumbSep" />
						<N8nText tag="h3" step="sm" bold color="text-dark">{{ title }}</N8nText>
					</li>
				</ol>
			</nav>
		</header>

		<section :class="$style.section" aria-labelledby="agent-quality-detail-what">
			<N8nText id="agent-quality-detail-what" tag="h4" step="sm" bold color="text-dark">{{
				i18n.baseText('agentQuality.detail.what')
			}}</N8nText>
			<div :class="$style.swap" data-test-id="agent-quality-detail-swap">
				<N8nText step="sm" color="text-light">{{ modelFrom }}</N8nText>
				<N8nIcon icon="arrow-right" size="medium" :class="$style.arrow" />
				<N8nText step="sm" bold color="text-dark">{{ modelTo }}</N8nText>
			</div>
		</section>

		<section :class="$style.section" aria-labelledby="agent-quality-detail-why">
			<N8nText id="agent-quality-detail-why" tag="h4" step="sm" bold color="text-dark">{{
				i18n.baseText('agentQuality.detail.why')
			}}</N8nText>
			<N8nText step="sm" color="text-base" :class="$style.why">{{ why }}</N8nText>
		</section>

		<section :class="$style.section" aria-labelledby="agent-quality-detail-examples">
			<div :class="$style.sectionHead">
				<N8nText id="agent-quality-detail-examples" tag="h4" step="sm" bold color="text-dark">{{
					i18n.baseText('agentQuality.detail.examples')
				}}</N8nText>
				<N8nButton
					variant="outline"
					size="small"
					icon="play"
					data-test-id="agent-quality-detail-replay-all"
					@click="replayAll"
					>{{ i18n.baseText('agentQuality.detail.replayAll') }}</N8nButton
				>
			</div>
			<!--
	The example, Now, the model in the band, and a last column for View and Replay. Now and the
	model share the width evenly. Replay turns the row's model cell into a live lane.
-->
			<div
				:class="$style.examples"
				role="table"
				:aria-label="i18n.baseText('agentQuality.detail.examples')"
				data-test-id="agent-quality-detail-examples"
			>
				<span :class="$style.band" aria-hidden="true" />
				<div role="row" :class="$style.exampleRow">
					<span role="columnheader" :class="$style.head" />
					<N8nText role="columnheader" step="2xs" color="text-light" :class="$style.head">{{
						i18n.baseText('agentQuality.detail.nowModel', { interpolate: { model: modelFrom } })
					}}</N8nText>
					<span role="columnheader" :class="[$style.head, $style.withHead]">
						<N8nText step="xs" bold color="text-dark">{{ modelTo }}</N8nText>
					</span>
				</div>
				<template v-for="example in rows" :key="example.id">
					<div
						role="row"
						:class="$style.exampleRow"
						:data-changed="example.changed ? 'true' : undefined"
						data-test-id="agent-quality-detail-example"
					>
						<span role="rowheader" :class="$style.cell">
							<N8nText step="sm" color="text-dark" :class="$style.exampleName">{{
								example.title
							}}</N8nText>
						</span>
						<span role="cell" :class="$style.cell">
							<span :class="$style.stack">
								<N8nText step="sm" :class="example.met ? $style.better : $style.worse">{{
									i18n.baseText(
										example.met ? 'agentQuality.detail.met' : 'agentQuality.detail.missed',
									)
								}}</N8nText>
								<span :class="$style.costTime">
									<N8nText step="2xs" color="text-light" :class="$style.number">{{
										formatChatCost(example.costUsd)
									}}</N8nText>
									<N8nText step="2xs" color="text-light" :class="$style.number">{{
										formatChatTime(example.durationMs)
									}}</N8nText>
								</span>
							</span>
						</span>
						<span
							role="cell"
							:class="[$style.cell, $style.withCell]"
							data-test-id="agent-quality-detail-with"
						>
							<N8nIcon v-if="!example.lane" icon="arrow-right" size="large" :class="$style.arrow" />
							<!-- The lane and the result share one slot, so the row keeps its height. -->
							<span :class="$style.slot">
								<span
									v-if="example.lane"
									:class="$style.lane"
									role="status"
									data-test-id="agent-quality-detail-lane"
								>
									<AgentRunLine
										:line="{ ...example.lane.line, meta: elapsedOf(example.lane) }"
										:class="$style.laneLine"
										live
										motion="fade"
										@select="view(example)"
									/>
								</span>
								<span
									:class="[$style.stack, { [$style.hidden]: example.lane }]"
									:aria-hidden="example.lane ? 'true' : undefined"
								>
									<N8nText
										step="sm"
										:bold="example.withMet !== example.met"
										:class="example.withMet ? $style.better : $style.worse"
										>{{
											i18n.baseText(
												example.withMet ? 'agentQuality.detail.met' : 'agentQuality.detail.missed',
											)
										}}</N8nText
									>
									<span :class="$style.costTime">
										<N8nText
											step="2xs"
											:color="example.changed ? 'text-dark' : 'text-light'"
											:class="$style.number"
											>{{ formatChatCost(example.withCostUsd) }}</N8nText
										>
										<N8nText
											step="2xs"
											:color="example.changed ? 'text-dark' : 'text-light'"
											:class="$style.number"
											>{{ formatChatTime(example.withDurationMs) }}</N8nText
										>
									</span>
								</span>
							</span>
							<span :class="$style.actions">
								<N8nButton
									variant="outline"
									size="small"
									:aria-label="
										i18n.baseText('agentQuality.detail.viewLabel', {
											interpolate: { name: example.title },
										})
									"
									data-test-id="agent-quality-detail-view"
									@click="view(example)"
									>{{ i18n.baseText('agentQuality.detail.view') }}</N8nButton
								>
								<N8nButton
									variant="outline"
									size="small"
									:icon="example.lane ? 'square' : 'play'"
									:aria-label="
										i18n.baseText(
											example.lane
												? 'agentQuality.detail.stopLabel'
												: 'agentQuality.detail.replayLabel',
											{ interpolate: { name: example.title } },
										)
									"
									data-test-id="agent-quality-detail-replay"
									@click="toggleReplay(example)"
									>{{
										i18n.baseText(
											example.lane ? 'agentQuality.detail.stop' : 'agentQuality.detail.replay',
										)
									}}</N8nButton
								>
							</span>
						</span>
					</div>
				</template>
			</div>
		</section>
	</div>
</template>

<style module lang="scss">
$row-line: var(--border-width) solid var(--border-color--subtle);

// The breadcrumb on the page background, then one white card for each section, evenly spaced.
.page {
	// The example name, then Now (one third) and the model with its buttons (two thirds).
	--quality-detail--columns: minmax(0, 0.9fr) minmax(0, 1fr) minmax(0, 2fr);

	display: flex;
	flex-direction: column;
	gap: var(--spacing--sm);
	width: 100%;
}

// The breadcrumb.
.header {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: var(--spacing--sm);
}

.crumbs {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--spacing--4xs);
	margin: 0;
	padding: 0;
	list-style: none;
}

.crumbLink {
	padding: 0;
	border: none;
	background: none;
	color: var(--text-color--subtle);
	font: inherit;
	font-size: var(--font-size--sm);
	cursor: pointer;

	@media (hover: hover) and (pointer: fine) {
		&:hover {
			color: var(--text-color);
		}
	}

	&:focus-visible {
		border-radius: var(--radius--xs);
		outline: var(--focus--border-width) solid var(--focus--border-color);
		outline-offset: 2px;
	}
}

.crumbCurrent {
	display: inline-flex;
	align-items: center;
	gap: var(--spacing--4xs);
	min-width: 0;
}

.crumbSep {
	color: var(--text-color--subtle);
}

// The card of the Past improvements list: an outline, a small shadow, the radius of a card.
.section {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--xs);
	min-width: 0;
	padding: var(--spacing--sm);
	border-radius: calc(var(--radius) + var(--spacing--5xs));
	outline: var(--border);
	background-color: var(--background--surface);
	box-shadow: var(--shadow--xs);
}

.swap {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--spacing--2xs);
}

.why {
	max-width: 65ch;
	text-wrap: pretty;
}

// The header of the examples: the title, and Replay all on the trailing side.
.sectionHead {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: var(--spacing--2xs);
}

// The examples: one grid, so the columns line up from row to row.
.examples {
	display: grid;
	position: relative;
	isolation: isolate;
	grid-template-columns: var(--quality-detail--columns);
}

.exampleRow {
	display: contents;
}

.head {
	display: flex;
	align-items: flex-end;
	min-width: 0;
	padding-block: var(--spacing--2xs);
}

.withHead {
	padding-inline-start: var(--spacing--sm);
}

.cell {
	display: flex;
	align-items: flex-start;
	gap: var(--spacing--xs);
	min-width: 0;
	padding-block: var(--spacing--xs);
	border-top: $row-line;
}

.withCell {
	padding-inline-start: var(--spacing--sm);
}

.exampleName {
	min-width: 0;
	padding-inline-end: var(--spacing--sm);
	overflow-wrap: break-word;
	text-wrap: pretty;
}

.stack {
	display: flex;
	flex-direction: column;
	min-width: 0;
}

// Cost and time, quiet under the result, kept apart by space alone.
.costTime {
	display: flex;
	flex-wrap: wrap;
	column-gap: var(--spacing--2xs);
}

// The lane and the result in one grid cell: the taller of the two sets the row height.
.slot {
	display: grid;
	flex: 1;
	min-width: 0;

	> * {
		grid-area: 1 / 1;
	}
}

// A lane of the run tile: the status icon, the current step in muted text, the time on the right.
.lane {
	display: flex;
	align-items: center;
	min-width: 0;
}

.laneLine {
	flex: 1;

	[data-test-id='agent-run-line-text'] {
		color: var(--text-color--subtle);
	}
}

.hidden {
	visibility: hidden;
}

// View and Replay, side by side at the end of the model column, inside the band.
.actions {
	display: flex;
	flex-shrink: 0;
	align-items: flex-start;
	gap: var(--spacing--4xs);
	padding-inline-end: var(--spacing--2xs);
}

// The band behind the whole model column, its buttons too. The model takes two thirds of the room
// after the example name, and now one third.
.band {
	position: absolute;
	z-index: -1;
	inset: 0;
	// An absolute item with an auto end line spans to the grid edge, so the column gets an end line.
	// The rows stay auto, so the band runs the full height.
	grid-column: 3 / 4;
	border: var(--border-width) solid
		color-mix(in srgb, var(--assistant--color--highlight-1) 16%, transparent);
	border-radius: var(--radius--sm);
	background: linear-gradient(
		to bottom,
		color-mix(in srgb, var(--assistant--color--highlight-1) 1.5%, transparent),
		color-mix(in srgb, var(--assistant--color--highlight-1) 8%, transparent)
	);
	pointer-events: none;
}

.better {
	color: var(--text-color--success);
}

.worse {
	color: var(--text-color--danger);
}

.arrow {
	flex-shrink: 0;
	color: var(--border-color--stronger);
}

.number {
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
}
</style>

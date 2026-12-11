<script setup lang="ts">
/**
 * Dev-only demo of the run tile, with sample data: Play all with three runs, a comparison block with
 * three rows that run at once and then compare, and twelve rows in the compact density. The route
 * exists in dev builds only.
 *
 * Query: `speed=4` plays four times faster, `at=mid|end` jumps to the middle or the end of the run,
 * and `comparison=<id>&project=<id>&agent=<id>` shows a real, saved comparison report too.
 */
import { N8nButton, N8nSegmentControl, N8nText } from '@n8n/design-system';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import AgentModelComparisonBlock from '@/features/agents/components/AgentModelComparisonBlock.vue';
import AgentModelComparisonReport from '@/features/agents/components/AgentModelComparisonReport.vue';
import AgentRunTile from '@/features/agents/components/runs/AgentRunTile.vue';
import AgentRunTileList from '@/features/agents/components/runs/AgentRunTileList.vue';
import {
	COMPARISON_LANES,
	COMPARISON_METRICS,
	COMPARISON_SAMPLES,
	PLAY_ALL_SAMPLES,
	compactSamples,
	type AgentRunSample,
} from '@/features/agents/components/runs/agentRunTile.samples';
import type { AgentRunLineSelectEvent } from '@/features/agents/components/runs/agentRunTile.types';
import { endedSame } from '@/features/agents/components/runs/agentRunTile.utils';
import { useAgentRunTile } from '@/features/agents/components/runs/useAgentRunTile';

/** Gap between the starts of two tiles, so they do not move in step. */
const STAGGER_MS = 450;
/** The pause after the last row finishes, before the numbers of the block appear. */
const REVEAL_DELAY_MS = 400;

const route = useRoute();
const router = useRouter();

type Speed = 1 | 4;
type Jump = 'start' | 'mid' | 'end';
const SPEEDS = [
	{ label: '1x', value: '1' },
	{ label: '4x', value: '4' },
];
const queryValue = (key: string) => {
	const value = route.query[key];
	return typeof value === 'string' ? value : undefined;
};
const speed = ref<Speed>(queryValue('speed') === '4' ? 4 : 1);
const initialJump: Jump =
	queryValue('at') === 'mid' ? 'mid' : queryValue('at') === 'end' ? 'end' : 'start';
const realReport = computed(() => {
	const [comparisonId, projectId, agentId] = [
		queryValue('comparison'),
		queryValue('project'),
		queryValue('agent'),
	];
	return comparisonId && projectId && agentId ? { comparisonId, projectId, agentId } : null;
});

const playAll = PLAY_ALL_SAMPLES.map((sample) => ({ sample, tile: useAgentRunTile() }));
const comparison = COMPARISON_SAMPLES.map((sample) => ({
	sample,
	tile: useAgentRunTile(COMPARISON_LANES),
}));
const comparisonRows = computed(() =>
	comparison.map(({ sample, tile }) => ({
		id: sample.id,
		same: endedSame(tile.phase.value, tile.lines.value),
		// A jump to the end shows the ended order at once, as the real report does for an old run.
		animate: !jumpedToEnd.value,
		sample,
		tile,
	})),
);
const jumpedToEnd = ref(false);
const comparisonDone = computed(() => comparison.every(({ tile }) => tile.phase.value === 'done'));
const revealed = ref(false);
/** A new key for the list on each play, so rows start in their first order again. */
const playCount = ref(0);
const compact = ref(compactSamples(Date.now()));

const lastSelected = ref<string>();
let generation = 0;
const timers = new Set<ReturnType<typeof setTimeout>>();

function later(fn: () => void, ms: number) {
	const timer = setTimeout(() => {
		timers.delete(timer);
		fn();
	}, ms);
	timers.add(timer);
}

watch(comparisonDone, (done) => {
	if (!done) {
		revealed.value = false;
		return;
	}
	const own = generation;
	later(() => {
		if (own === generation) revealed.value = true;
	}, REVEAL_DELAY_MS / speed.value);
});

/** The sample time, in ms at 1x, when every comparison row has finished. */
const comparisonLength = Math.max(
	...COMPARISON_SAMPLES.map(
		(sample, index) =>
			index * STAGGER_MS + sample.steps.reduce((sum, step) => sum + step.pauseMs, 0),
	),
);

/**
 * Plays a sample from the sample time `from` (ms at 1x). Events before it apply at once, so the tile
 * opens mid-run. The rest follow at the chosen speed.
 */
function play(
	tile: ReturnType<typeof useAgentRunTile>,
	sample: AgentRunSample,
	delay: number,
	from: number,
) {
	const own = generation;
	tile.reset();
	let at = delay;
	for (const { event, pauseMs } of sample.steps) {
		const eventAt = at;
		const apply = () => {
			if (own !== generation) return;
			const startedAt =
				Date.now() - Math.max(0, Math.min(from, comparisonLength) - eventAt) / speed.value;
			tile.push(event.type === 'start' ? { type: 'start', at: startedAt } : event);
		};
		if (eventAt <= from) apply();
		else later(apply, (eventAt - from) / speed.value);
		at += pauseMs;
	}
}

function playFrom(jump: Jump) {
	generation += 1;
	for (const timer of timers) clearTimeout(timer);
	timers.clear();
	jumpedToEnd.value = jump === 'end';
	revealed.value = false;
	playCount.value += 1;
	const from = jump === 'end' ? Infinity : jump === 'mid' ? comparisonLength / 2 : 0;
	playAll.forEach(({ tile, sample }, index) => play(tile, sample, index * STAGGER_MS, from));
	comparison.forEach(({ tile, sample }, index) => play(tile, sample, index * STAGGER_MS, from));
	compact.value = compactSamples(Date.now());
	if (jump === 'end') revealed.value = true;
	void router.replace({ query: { ...route.query, at: jump === 'start' ? undefined : jump } });
}

const replay = () => playFrom('start');

function setSpeed(value: string) {
	speed.value = value === '4' ? 4 : 1;
	void router.replace({ query: { ...route.query, speed: speed.value === 1 ? undefined : '4' } });
	replay();
}

function onSelect(title: string, event: AgentRunLineSelectEvent) {
	lastSelected.value = `${title}: ${event.lineId}${event.step === undefined ? '' : `, step ${event.step}`}`;
}

onMounted(() => playFrom(initialJump));
onBeforeUnmount(() => {
	generation += 1;
	for (const timer of timers) clearTimeout(timer);
});
</script>

<!-- Dev-only demo: its text is sample data and is not translated. -->
<template>
	<div :class="$style.page" data-test-id="agent-run-tile-demo">
		<header :class="$style.top">
			<N8nText tag="h1" size="xlarge">Run tiles</N8nText>
			<N8nButton variant="outline" size="small" data-test-id="demo-replay" @click="replay">
				Replay
			</N8nButton>
			<N8nSegmentControl
				:model-value="String(speed)"
				:options="SPEEDS"
				size="small"
				aria-label="Speed"
				data-test-id="demo-speed"
				@update:model-value="setSpeed"
			/>
			<N8nButton variant="ghost" size="small" data-test-id="demo-jump-mid" @click="playFrom('mid')">
				Jump to mid-run
			</N8nButton>
			<N8nButton variant="ghost" size="small" data-test-id="demo-jump-end" @click="playFrom('end')">
				Jump to end
			</N8nButton>
			<N8nText v-if="lastSelected" size="small" color="text-light" data-test-id="demo-selected">
				Clicked: {{ lastSelected }}
			</N8nText>
		</header>

		<section :class="$style.section" data-test-id="demo-play-all">
			<N8nText tag="h2" size="medium" color="text-dark">Play all, 3 runs</N8nText>
			<div :class="$style.pane">
				<AgentRunTile
					v-for="{ sample, tile } in playAll"
					:key="sample.id"
					:title="sample.title"
					:phase="tile.phase.value"
					:lines="tile.lines.value"
					:focus-line-id="tile.focusLineId.value"
					:started-at="tile.startedAt.value"
					@select="onSelect(sample.title, $event)"
				/>
			</div>
		</section>

		<section :class="$style.section" data-test-id="demo-comparison">
			<N8nText tag="h2" size="medium" color="text-dark"
				>Model: {{ COMPARISON_LANES[0].label }} → {{ COMPARISON_LANES[1].label }}</N8nText
			>
			<div :class="$style.block">
				<AgentModelComparisonBlock
					:now="COMPARISON_LANES[0].label ?? ''"
					:trying="COMPARISON_LANES[1].label ?? ''"
					:metrics="COMPARISON_METRICS"
					:revealed="revealed"
				>
					<AgentRunTileList :key="playCount" :rows="comparisonRows">
						<template #default="{ row }">
							<AgentRunTile
								:title="row.sample.title"
								:phase="row.tile.phase.value"
								:lines="row.tile.lines.value"
								:focus-line-id="row.tile.focusLineId.value"
								:started-at="row.tile.startedAt.value"
								layout="columns"
								@select="onSelect(row.sample.title, $event)"
							/>
						</template>
					</AgentRunTileList>
				</AgentModelComparisonBlock>
			</div>
		</section>

		<section v-if="realReport" :class="$style.section" data-test-id="demo-real-report">
			<N8nText tag="h2" size="medium" color="text-dark">Saved comparison</N8nText>
			<AgentModelComparisonReport
				:project-id="realReport.projectId"
				:agent-id="realReport.agentId"
				:comparison-id="realReport.comparisonId"
			/>
		</section>

		<section :class="$style.section" data-test-id="demo-compact">
			<N8nText tag="h2" size="medium" color="text-dark">Compact, 12 rows</N8nText>
			<div :class="[$style.pane, $style.compactPane]">
				<AgentRunTile
					v-for="row in compact"
					:key="row.id"
					:title="row.title"
					:phase="row.phase"
					:lines="row.lines"
					:focus-line-id="row.focusLineId"
					:started-at="row.startedAt"
					density="compact"
					@select="onSelect(row.title, $event)"
				/>
			</div>
		</section>
	</div>
</template>

<style module lang="scss">
.page {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--xl);
	height: 100%;
	padding: var(--spacing--xl) var(--spacing--lg);
	overflow-y: auto;
	// The sticky decision row of the block takes this colour.
	--agent-comparison--page: var(--background--surface);
	background: var(--agent-comparison--page);
}

.top {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--spacing--sm);
}

.section {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--2xs);
}

// A fixed width of about 880px: each column reads at 60–65 characters, and the block does not grow
// when its numbers appear.
.block {
	width: 55rem;
	max-width: 100%;
}

.pane {
	display: grid;
	gap: var(--spacing--3xs);
	max-width: 36rem;
	padding: var(--spacing--2xs);
	border-radius: var(--radius--lg);
	background: var(--background--subtle);
}

.compactPane {
	grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr));
	max-width: none;
	gap: var(--spacing--4xs);
}
</style>

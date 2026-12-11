<script setup lang="ts">
import { N8nButton } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';
import { computed } from 'vue';

import AgentChatExampleButton from '@/features/agents/components/quality/AgentChatExampleButton.vue';
import AgentRunRows from '@/features/agents/components/runs/AgentRunRows.vue';
import type {
	RunCellStatus,
	RunRow,
	RunRowsColumn,
	RunRowsTotal,
} from '@/features/agents/components/runs/agentRunRows.types';
import { formatElapsed } from '@/features/agents/components/runs/agentRunTile.utils';

import AgentHeldActionIcon from './AgentHeldActionIcon.vue';
import {
	openPlayAllRun,
	playAllActive,
	playAllGoalKey,
	playAllReached,
	playAllRunning,
	playAllSetting,
	playAllState,
	playAllStubbed,
	type PlayAllRun,
} from './playAllScenarios';
import {
	LANDING_SCENARIOS,
	landingScenarioPrompt,
	safeTestingVariants,
} from './safeTestingVariants';

/**
 * Local design exploration (`st_intro=container`): the top of one tinted container
 * that also holds the composer. A title, one line on what a test does, a helper
 * row, and scenario starters, one per row. Play all replaces them with one
 * scoreboard row per goal: a live line while the chat runs, then the goal check's
 * reason, with a fix action on a goal that was missed. When all are done, an
 * action row fixes the agent or starts over.
 */
const props = withDefaults(
	defineProps<{ canFix?: boolean; projectId?: string; agentId?: string }>(),
	{ canFix: false, projectId: undefined, agentId: undefined },
);

const emit = defineEmits<{
	'select-prompt': [prompt: string];
	'play-all': [];
	fix: [scenarioIds: string[]];
	'start-over': [];
}>();

const i18n = useI18n();
function runOf(scenarioId: string): PlayAllRun | undefined {
	return playAllState.runs[scenarioId];
}

const REPLYING: PlayAllRun['line']['key'] = 'agents.testRun.explore.playAll.line.replying';

/** The live line of a running tile, for example "Looking up INV-2291 in Gmail…". */
function liveLine(run: PlayAllRun): string {
	return i18n.baseText(run.line.key, { interpolate: run.line.interpolate });
}

function isReplying(run: PlayAllRun): boolean {
	return run.line.key === REPLYING && run.preview.length > 0;
}

function isFinished(run: PlayAllRun | undefined): run is PlayAllRun {
	return run !== undefined && run.status !== 'running';
}

/** The summary and the done tiles show once no run is left. */
const allDone = computed(() => playAllActive.value && !playAllRunning.value);

/** One column: the agent under test. A single run has no header, so the label stays unused. */
const playAllColumns: RunRowsColumn[] = [{ id: 'agent', model: '' }];

/**
 * Only an assessed miss is red. A check that could not run, or a chat that broke, is "Couldn't
 * check": a neutral mark with a short reason, and no fix to offer.
 */
function cellStatus(run: PlayAllRun): RunCellStatus {
	if (run.status === 'running') return run.startedAt === undefined ? 'idle' : 'running';
	// A chat that broke, or stopped on an error, has no result to check.
	if (run.status === 'failed' || run.stop === 'error') return 'unchecked';
	if (run.verdict === 'achieved') return 'ok';
	if (run.verdict === 'not_achieved') return 'failed';
	return 'unchecked';
}

/** The live line: what happens now, the reply as it streams, then the goal check's reason. */
function rowLine(run: PlayAllRun): RunRow['line'] {
	if (run.startedAt === undefined) return undefined;
	if (run.status === 'failed' || (run.status === 'done' && run.stop === 'error'))
		return { text: i18n.baseText('agents.testRun.explore.playAll.errorReason') };
	if (run.status === 'done' && run.verdict === 'inconclusive') {
		return {
			text: run.reason || i18n.baseText('agents.testRun.explore.playAll.uncheckedReason'),
		};
	}
	if (run.status === 'done') return run.reason ? { text: run.reason } : undefined;
	if (isReplying(run)) return { text: run.preview };
	return {
		text: liveLine(run),
		thinking: run.line.key === 'agents.testRun.explore.playAll.line.thinking',
	};
}

const playAllRows = computed((): RunRow[] =>
	LANDING_SCENARIOS.flatMap((scenario) => {
		const run = runOf(scenario.id);
		if (!run) return [];
		const goalKey = playAllGoalKey(scenario.id);
		const status = cellStatus(run);
		const line = rowLine(run);
		return [
			{
				id: scenario.id,
				goal: goalKey ? i18n.baseText(goalKey) : i18n.baseText(scenario.labelKey),
				cells: [
					{
						columnId: 'agent',
						status,
						...(run.startedAt !== undefined ? { startedAt: run.startedAt } : {}),
						...(run.endedAt !== undefined ? { endedAt: run.endedAt } : {}),
						sessionId: run.sessionId,
					},
				],
				done: isFinished(run),
				watched: true,
				...(line ? { line } : {}),
				canFix: props.canFix && status === 'failed',
				// GYM FAKE: a scripted chat is never stored, so it cannot be an example.
				canMark: Boolean(
					props.projectId && props.agentId && run.sessionId && !safeTestingVariants.mock,
				),
			},
		];
	}),
);

/** Reached the goal and the average time. Play all has no cost per chat to show. */
const playAllTotals = computed((): RunRowsTotal[] => {
	const runs = Object.values(playAllState.runs);
	const times = runs
		.filter((run) => run.startedAt !== undefined && run.endedAt !== undefined)
		.map((run) => (run.endedAt ?? 0) - (run.startedAt ?? 0));
	const totals: RunRowsTotal[] = [
		{
			id: 'reached',
			label: i18n.baseText('agentRunRows.total.reached'),
			values: [{ columnId: 'agent', text: summaryCount.value }],
		},
	];
	if (times.length) {
		totals.push({
			id: 'time',
			label: i18n.baseText('agentRunRows.total.time'),
			values: [
				{
					columnId: 'agent',
					text: formatElapsed(times.reduce((sum, time) => sum + time, 0) / times.length),
				},
			],
		});
	}
	return totals;
});

const summaryCount = computed(() =>
	i18n.baseText('agentRunRows.total.count', {
		interpolate: {
			reached: String(playAllReached.value.reached),
			total: String(playAllReached.value.total),
		},
	}),
);
</script>

<template>
	<div :class="$style.landing" data-testid="agent-test-landing-container">
		<!-- Play all: one scoreboard row per goal. It replaces the intro and the starters. -->
		<AgentRunRows
			v-if="playAllActive"
			:title="i18n.baseText('agentRunRows.testRun')"
			:columns="playAllColumns"
			:rows="playAllRows"
			:totals="playAllTotals"
			:note="playAllStubbed ? i18n.baseText('agentRunRows.sampleChecks') : undefined"
			data-testid="agent-test-play-all-rows"
			@open="(row) => openPlayAllRun(row.id, row.goal)"
		>
			<template #row-end="{ row }">
				<AgentChatExampleButton
					v-if="row.canMark && projectId && agentId && runOf(row.id)?.sessionId"
					:project-id="projectId"
					:agent-id="agentId"
					:session-id="runOf(row.id)?.sessionId ?? ''"
				/>
			</template>
			<template #row-actions="{ row }">
				<N8nButton
					v-if="row.canFix"
					variant="solid"
					size="xsmall"
					:label="i18n.baseText('agents.testRun.explore.playAll.fix')"
					data-testid="agent-play-all-fix"
					data-attr="agent-play-all-fix"
					@click.stop="emit('fix', [row.id])"
				/>
			</template>
		</AgentRunRows>
		<template v-else>
			<h3 :class="$style.title">
				{{ i18n.baseText('agents.testRun.explore.landing.title') }}
			</h3>
			<p :class="$style.body">
				{{ i18n.baseText('agents.testRun.explore.landing.body') }}
			</p>
			<div :class="$style.helperRow">
				<p :class="$style.helper">
					{{
						i18n.baseText(
							playAllSetting
								? 'agents.testRun.explore.landing.tryScenario'
								: 'agents.testRun.explore.landing.helper',
						)
					}}
				</p>
				<N8nButton
					v-if="playAllSetting"
					variant="outline"
					size="xsmall"
					icon="fast-forward"
					:label="i18n.baseText('agents.testRun.explore.playAll.button')"
					data-testid="agent-test-play-all"
					data-attr="agent-test-play-all"
					@click="emit('play-all')"
				/>
			</div>
		</template>
		<div v-if="!playAllActive" :class="$style.chips" data-testid="agent-test-run-starter-chips">
			<button
				v-for="scenario in LANDING_SCENARIOS"
				:key="scenario.id"
				type="button"
				:class="$style.chip"
				:data-scenario="scenario.id"
				data-testid="agent-test-run-starter-chip"
				data-attr="agent-test-landing-scenario"
				@click="emit('select-prompt', landingScenarioPrompt(scenario))"
			>
				<span :class="$style.chipText">
					<span :class="$style.chipLabel">{{ i18n.baseText(scenario.labelKey) }}</span>
				</span>
				<AgentHeldActionIcon
					v-if="scenario.appNodeType"
					:action="{ icon: 'message-square', nodeType: scenario.appNodeType }"
					:size="16"
					:class="$style.chipApp"
					aria-hidden="true"
					data-testid="agent-test-landing-scenario-app"
				/>
			</button>
		</div>
		<!-- What next: each missed row has its own fix; here only the way back to the start. -->
		<div v-if="allDone" :class="$style.actions" data-testid="agent-test-play-all-actions">
			<N8nButton
				variant="outline"
				size="small"
				:label="i18n.baseText('agents.testRun.explore.playAll.startOver')"
				data-testid="agent-test-play-all-start-over"
				data-attr="agent-test-play-all-start-over"
				@click="emit('start-over')"
			/>
		</div>
		<p v-else-if="playAllSetting && !playAllActive" :class="$style.writeOwn">
			{{ i18n.baseText('agents.testRun.explore.landing.writeOwn') }}
		</p>
	</div>
</template>

<style module lang="scss">
/*
 * One rhythm: 4xs to 2xs inside a group, lg to xl between groups. No inline padding:
 * the text, the chips and the composer share the container's inner edge.
 */
.landing {
	display: flex;
	flex-direction: column;
	/* The dock pins the composer to the bottom: on a short screen the tiles scroll, not clip. */
	max-height: calc(100dvh - var(--spacing--5xl) - var(--spacing--3xl));
	overflow-y: auto;
	padding-block-start: var(--spacing--3xs);
}

.title {
	margin: 0;
	color: var(--text-color);
	font-size: var(--font-size--md);
	font-weight: var(--font-weight--bold);
	line-height: var(--line-height--md);
}

/* The body line, the helper and the write-own line share one secondary text style. */
.body,
.helper,
.writeOwn {
	color: var(--text-color--subtle);
	font-size: var(--font-size--sm);
	font-weight: var(--font-weight--regular);
	line-height: var(--line-height--md);
	text-wrap: pretty;
}

.body {
	margin: var(--spacing--4xs) 0 0;
}

/* The helper text on the left, Play all on the right, on one baseline. */
.helperRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--spacing--2xs);
	min-height: var(--spacing--lg);
	margin: var(--spacing--xl) 0 var(--spacing--2xs);
}

/* Introduces the composer below, on the same inner edge as the chips. */
.writeOwn {
	margin: var(--spacing--lg) 0 0;
}

.helper {
	margin: 0;
}

.chips {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--2xs);
}

.chip {
	position: relative;
	isolation: isolate;
	display: flex;
	align-items: center;
	gap: var(--spacing--xs);
	overflow: hidden;
	min-width: 0;
	padding: var(--spacing--xs) var(--spacing--sm);
	border: var(--border);
	border-radius: var(--radius--lg);
	background-color: var(--background--surface);
	color: var(--text-color);
	font: inherit;
	font-size: var(--font-size--sm);
	font-weight: var(--font-weight--medium);
	line-height: var(--line-height--md);
	text-align: start;
	cursor: pointer;
	transition:
		background-color 100ms var(--easing--ease-out),
		border-color 100ms var(--easing--ease-out);

	&:hover {
		background-color: var(--background--hover);
	}

	&:focus-visible {
		outline: var(--focus--border-width, 2px) solid var(--focus--border-color, currentColor);
		outline-offset: var(--spacing--5xs);
	}
}

@keyframes shimmer {
	from {
		opacity: 0.15;
	}

	to {
		opacity: 1;
	}
}

/*
 * The results end in their actions, one group gap below the tiles, across the
 * full width. The primary action leads; alone, Start over takes the whole row.
 */
.actions {
	display: flex;
	justify-content: flex-end;
	gap: var(--spacing--2xs);
	margin-block-start: var(--spacing--md);
}

.chipApp {
	flex-shrink: 0;
}

.chipText {
	flex: 1;
	display: flex;
	flex-direction: column;
	gap: var(--spacing--5xs);
	min-width: 0;
}

.chipLabel {
	min-width: 0;
}

@media (prefers-reduced-motion: reduce) {
	.chip {
		transition: none;
	}
}
</style>

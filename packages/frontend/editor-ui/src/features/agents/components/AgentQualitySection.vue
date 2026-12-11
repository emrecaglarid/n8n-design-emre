<script setup lang="ts">
/**
 * The agent's Improve tab, as separate cards of model rows with the metrics as columns: at launch
 * and now; our suggestion under it (or a note); then the models you test. The selected row grows a
 * second line that sums up the switch, with Apply to draft. A model opens its own page in the tab,
 * from the `change` query. `?wins=none` drops the emphasis on the best value of each metric among
 * the suggestion and the models you test.
 * A saved comparison opens from the `comparison` query; `from` says where the builder came from.
 *
 * GYM FAKE: every number comes from `utils/qualitySample.ts`, the same on any instance. A model you
 * try replays the examples in a run tile on a timer, then fills its row; the first replay of
 * `SAMPLE_FAILING_MODEL_ID` fails for a missing credential. `?quality=need|good|checking|few-examples|applied`
 * and `?suggestions=none` pick the other states of the tab, for reviews and screenshots.
 */
import { useToast } from '@n8n/composables/useToast';
import { useI18n } from '@n8n/i18n';
import { useNow } from '@vueuse/core';
import { computed, onBeforeUnmount, ref, shallowRef, type Ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import AgentModelComparisonReport from '@/features/agents/components/AgentModelComparisonReport.vue';
import AgentQualityLanding, {
	type CheckRun,
} from '@/features/agents/components/quality/AgentQualityLanding.vue';
import AgentQualityChangeDetail from '@/features/agents/components/quality/AgentQualityChangeDetail.vue';
import type { ModelTableRow } from '@/features/agents/components/quality/AgentQualityModelTable.vue';
import type { AgentRunLineData } from '@/features/agents/components/runs/agentRunTile.types';
import { formatElapsed } from '@/features/agents/components/runs/agentRunTile.utils';
import { useAgentRunTile } from '@/features/agents/components/runs/useAgentRunTile';
import { useAgentQuality } from '@/features/agents/composables/useAgentQuality';
import { useAgentRunSidePane } from '@/features/agents/composables/useAgentRunSidePane';
import { useModelCatalog } from '@/features/agents/composables/useModelCatalog';
import { useTryChange, type AppliedTry } from '@/features/agents/composables/useTryChange';
import { resolveModelCapabilities } from '@/features/agents/provider-capabilities';
import type { AgentJsonConfig } from '@/features/agents/types';
import { COMPARISON_QUERY_PARAM } from '@/features/agents/constants';
import type { HistoryResult } from '@/features/agents/utils/comparison-format';
import { sanitizeModelId } from '@/features/agents/utils/model-string';
import { normalizeWebSearchForModelChange } from '@/features/agents/utils/nativeWebSearch';
import { normalizePromptCachingForModelChange } from '@/features/agents/utils/promptCaching';
import {
	improveSlotState,
	metricWinners,
	modelCells,
	switchParts,
	type LandingDelta,
	type ModelCell,
	type ModelNumbers,
} from '@/features/agents/utils/quality-landing';
import {
	SAMPLE_EXAMPLES,
	SAMPLE_FAILING_MODEL_ID,
	SAMPLE_LAUNCH_MODEL,
	SAMPLE_MODELS,
	SAMPLE_NEED_FAILURE,
	SAMPLE_NOW_MODEL,
	sampleModel,
	sampleReplaySteps,
	sampleTranscript,
	type SampleModel,
} from '@/features/agents/utils/qualitySample';
import { normalizeReasoningForModelChange } from '@/features/agents/utils/reasoning';

const props = defineProps<{
	projectId: string;
	agentId: string;
	agentName?: string;
	/** The agent's config, so "Apply to draft" can change its model. */
	config?: AgentJsonConfig | null;
}>();

const emit = defineEmits<{ 'update:config': [changes: Partial<AgentJsonConfig>] }>();

const i18n = useI18n();
const route = useRoute();
const router = useRouter();
const toast = useToast();
const quality = useAgentQuality();
const tries = useTryChange(() => props.agentId);
const sidePane = useAgentRunSidePane();
const { catalog, ensureLoaded } = useModelCatalog();
void ensureLoaded(props.projectId);

const queryString = (key: string) => {
	const value = route.query[key];
	return typeof value === 'string' && value ? value : undefined;
};

const openComparisonId = computed(() => queryString(COMPARISON_QUERY_PARAM) ?? null);
const arrivedFrom = computed(() => {
	const from = queryString('from');
	return from === 'inbox' || from === 'slack' || from === 'quality' ? from : undefined;
});

async function closeComparison() {
	await router.replace({
		query: {
			...route.query,
			[COMPARISON_QUERY_PARAM]: undefined,
			candidate: undefined,
			from: undefined,
		},
	});
}

/** A model's own page, from the `change` query. */
const openChangeId = computed(() => queryString('change') ?? null);
async function setChange(value: string | null) {
	await router.replace({ query: { ...route.query, change: value ?? undefined, from: undefined } });
}

// ---------------------------------------------------------------------------
// The numbers: at launch, now, and each model on the same examples
// ---------------------------------------------------------------------------

const toNumbers = (check: {
	reached: number;
	total: number;
	costUsd: number;
	durationMs: number;
}) => ({
	reached: check.reached,
	total: check.total,
	costUsd: check.costUsd,
	durationMs: check.durationMs,
});
const launchNumbers = toNumbers(quality.checks[0]);
const latestNumbers = toNumbers(quality.checks[quality.checks.length - 1]);

const fixture = computed(() => queryString('quality'));

/** The model applied to the draft from this page, until you undo it or leave. */
const appliedId = ref<string | null>(
	fixture.value === 'applied' ? (quality.suggested.value?.modelId ?? null) : null,
);

/**
 * Our suggestion: the one that waits for a decision, or the one you just applied, which stays in
 * place with Undo. GYM FAKE: `?suggestions=none` and the fixtures without one hide it.
 */
const suggestedModel = computed<SampleModel | undefined>(() => {
	if (queryString('suggestions') === 'none') return undefined;
	if (['good', 'need', 'checking', 'few-examples'].includes(fixture.value ?? '')) return undefined;
	const applied = quality.suggested.value;
	if (applied && applied.modelId === appliedId.value) return sampleModel(applied.modelId);
	return sampleModel(quality.suggestion.value?.modelId);
});

const slotState = computed(() => improveSlotState(fixture.value, Boolean(suggestedModel.value)));
const needsYou = computed(() => fixture.value === 'need');

/** Now, with one example that stopped reaching its goal in the "Needs you" state. */
const nowNumbers = computed<ModelNumbers>(() =>
	needsYou.value
		? { ...latestNumbers, reached: Math.max(latestNumbers.reached - 1, 0) }
		: latestNumbers,
);

const numbersOf = (model: SampleModel): ModelNumbers => ({
	reached: model.reached,
	total: latestNumbers.total,
	costUsd: model.costUsd,
	durationMs: model.durationMs,
});

// ---------------------------------------------------------------------------
// The models you try: each replays the examples in a run tile, then fills its row
// ---------------------------------------------------------------------------

interface LaneTime {
	start: number;
	end?: number;
}

interface TriedModel {
	model: SampleModel;
	tile: ReturnType<typeof useAgentRunTile>;
	/** When each lane started and ended, for the time at the end of its line. */
	times: Ref<Record<string, LaneTime>>;
	done: Ref<boolean>;
	/** The replay could not run. */
	failed: Ref<boolean>;
	stop: () => void;
}

type TileRun = Omit<TriedModel, 'stop'>;

/** GYM FAKE: the step between two examples in the run tile. */
const TILE_STAGGER_MS = 400;
/** GYM FAKE: when each step of one example lands, from its start. */
const TILE_STEPS_MS = { tool: 700, reply: 1400, verdict: 2300 };
/** GYM FAKE: the row fills in a moment after the last goal check. */
const TILE_SETTLE_MS = 700;

/**
 * GYM FAKE: plays the examples with a model in a run tile, one lane each. Each example thinks,
 * uses its tool, answers and gets its goal check, with the words of its sample replay. The goal
 * of an example flips when the model flips it. Returns a stop.
 */
function playTile(own: TileRun, onEnd?: () => void) {
	const timers = new Set<ReturnType<typeof setTimeout>>();
	const at = (ms: number, fn: () => void) => {
		const timer = setTimeout(() => {
			timers.delete(timer);
			fn();
		}, ms);
		timers.add(timer);
	};
	const { tile, times, model } = own;
	tile.push({ type: 'start', at: Date.now() });
	SAMPLE_EXAMPLES.forEach((example, index) => {
		const lane = example.id;
		const met = model.flips.includes(example.id) ? !example.met : example.met;
		const events = sampleReplaySteps(example.id, met).map((step) => step.event);
		const tool = events.find((event) => event.type === 'tool');
		const reply = events.find((event) => event.type === 'reply');
		const verdict = events.find((event) => event.type === 'verdict');
		const from = index * TILE_STAGGER_MS;
		at(from, () => {
			times.value = { ...times.value, [lane]: { start: Date.now() } };
			tile.push({ type: 'thinking', lane });
		});
		if (tool?.type === 'tool') {
			at(from + TILE_STEPS_MS.tool, () => tile.push({ type: 'tool', text: tool.text, lane }));
		}
		if (reply?.type === 'reply') {
			at(from + TILE_STEPS_MS.reply, () => tile.push({ type: 'reply', text: reply.text, lane }));
		}
		at(from + TILE_STEPS_MS.verdict, () => {
			times.value = { ...times.value, [lane]: { ...times.value[lane], end: Date.now() } };
			tile.push({
				type: 'verdict',
				verdict: met ? 'achieved' : 'not_achieved',
				reason: verdict?.type === 'verdict' ? verdict.reason : example.title,
				lane,
			});
		});
	});
	const last = (SAMPLE_EXAMPLES.length - 1) * TILE_STAGGER_MS + TILE_STEPS_MS.verdict;
	at(last + TILE_SETTLE_MS, () => {
		own.done.value = true;
		onEnd?.();
	});
	return () => {
		for (const timer of timers) clearTimeout(timer);
		timers.clear();
	};
}

/** GYM FAKE: when the replay of the failing model stops, from its start. */
const TILE_FAIL_MS = 1500;

/** GYM FAKE: starts a replay that stops early, as when the provider has no credential. */
function failTile(own: TileRun) {
	own.tile.push({ type: 'start', at: Date.now() });
	const first = SAMPLE_EXAMPLES[0];
	own.times.value = { [first.id]: { start: Date.now() } };
	own.tile.push({ type: 'thinking', lane: first.id });
	const timer = setTimeout(() => (own.failed.value = true), TILE_FAIL_MS);
	return () => clearTimeout(timer);
}

const newRun = (model: SampleModel): TileRun => ({
	model,
	tile: useAgentRunTile(
		SAMPLE_EXAMPLES.map((example) => ({ id: example.id, label: example.title })),
	),
	times: ref<Record<string, LaneTime>>({}),
	done: ref(false),
	failed: ref(false),
});

/** The lines of a tile: one lane for each example, each with its own time. */
const clock = useNow({ interval: 250 });
function tileLines(own: TileRun): AgentRunLineData[] {
	return own.tile.lines.value
		.filter((line) => line.role === 'agent')
		.map((line) => {
			const time = own.times.value[line.id];
			if (!time) return line;
			const end = time.end ?? clock.value.getTime();
			return { ...line, meta: formatElapsed(Math.max(0, end - time.start)) };
		});
}

const tried = shallowRef<TriedModel[]>([]);

/** The models you can still try: not the model of now, not the suggestion, not one you added. */
const tryOptions = computed(() =>
	SAMPLE_MODELS.filter(
		(model) =>
			model.id !== suggestedModel.value?.id &&
			!tried.value.some((own) => own.model.id === model.id),
	).map((model) => ({ value: model.id, label: model.id })),
);

function tryModel(id: string) {
	const model = sampleModel(id);
	if (!model || tried.value.some((own) => own.model.id === id)) return;
	const own = newRun(model);
	const stop = model.id === SAMPLE_FAILING_MODEL_ID ? failTile(own) : playTile(own);
	tried.value = [...tried.value, { ...own, stop }];
}

/** Replays a model whose replay failed. GYM FAKE: the retry always runs. */
function retryModel(id: string) {
	const index = tried.value.findIndex((own) => own.model.id === id);
	if (index < 0) return;
	tried.value[index].stop();
	const own = newRun(tried.value[index].model);
	const next = [...tried.value];
	next[index] = { ...own, stop: playTile(own) };
	tried.value = next;
}

/** GYM FAKE: `?quality=checking` replays the examples with the models on a loop, as a check would. */
const check = shallowRef<TriedModel | null>(null);
let unmounted = false;
function startCheck() {
	if (unmounted) return;
	const own = newRun(SAMPLE_MODELS[0]);
	check.value = { ...own, stop: playTile(own, () => setTimeout(startCheck, TILE_SETTLE_MS)) };
}
if (fixture.value === 'checking') startCheck();

const checkRun = computed<CheckRun | undefined>(() => {
	const own = check.value;
	if (!own) return undefined;
	return {
		phase: own.tile.phase.value,
		lines: tileLines(own),
		focusLineId: own.tile.focusLineId.value,
		startedAt: own.tile.startedAt.value,
	};
});

function removeModel(id: string) {
	tried.value.find((own) => own.model.id === id)?.stop();
	tried.value = tried.value.filter((own) => own.model.id !== id);
	if (selectedId.value === id) selectedId.value = null;
}

onBeforeUnmount(() => {
	unmounted = true;
	for (const own of tried.value) own.stop();
	check.value?.stop();
});

// ---------------------------------------------------------------------------
// The rows
// ---------------------------------------------------------------------------

const NOW_ID = 'now';
const LAUNCH_ID = 'launch';

/** The models that can be compared: now, the suggestion, and the tries that finished. */
const finished = computed(() => [
	...(suggestedModel.value ? [suggestedModel.value] : []),
	...tried.value.filter((own) => own.done.value).map((own) => own.model),
]);

/** The best value of each metric, among now and the models that finished. Only the suggestions show it. */
const winners = computed(() =>
	queryString('wins') === 'none'
		? {}
		: metricWinners([
				{ id: NOW_ID, numbers: nowNumbers.value },
				...finished.value.map((model) => ({ id: model.id, numbers: numbersOf(model) })),
			]),
);

function goalsPart(delta: LandingDelta): string {
	if (delta.kind !== 'goals') return i18n.baseText('agentQuality.models.summary.sameGoals');
	return i18n.baseText(
		delta.direction === 'more'
			? 'agentQuality.models.summary.moreGoals'
			: 'agentQuality.models.summary.fewerGoals',
		{ adjustToNumber: delta.count, interpolate: { count: String(delta.count) } },
	);
}

function percentPart(delta: LandingDelta, metric: 'cost' | 'time'): string | undefined {
	if (delta.kind !== 'percent') return undefined;
	const key =
		metric === 'cost'
			? delta.direction === 'down'
				? 'agentQuality.models.summary.cheaper'
				: 'agentQuality.models.summary.pricier'
			: delta.direction === 'down'
				? 'agentQuality.models.summary.faster'
				: 'agentQuality.models.summary.slower';
	return i18n.baseText(key, { interpolate: { percent: String(delta.percent) } });
}

/** One sentence on a switch: "81% cheaper and 42% faster, same goals on your examples". */
function summaryOf(cells: ModelCell[]): string | undefined {
	const deltaOf = (id: ModelCell['id']) => cells.find((cell) => cell.id === id)?.delta;
	const goals = deltaOf('goals');
	const cost = deltaOf('cost');
	const time = deltaOf('time');
	if (!goals || !cost || !time) return undefined;
	const moved = [percentPart(cost, 'cost'), percentPart(time, 'time')].filter(
		(part): part is string => Boolean(part),
	);
	const changes =
		moved.length === 2
			? i18n.baseText('agentQuality.models.summary.and', {
					interpolate: { first: moved[0], second: moved[1] },
				})
			: moved[0];
	const goalsText = goalsPart(goals);
	// When the goals move, they lead. When they hold, the cost and the time lead.
	const [first, second] = goals.kind === 'goals' ? [goalsText, changes] : [changes, goalsText];
	const sentence =
		first && second
			? i18n.baseText('agentQuality.models.summary.sentence', { interpolate: { first, second } })
			: i18n.baseText('agentQuality.models.summary.only', {
					interpolate: { first: first ?? second ?? goalsText },
				});
	return sentence.charAt(0).toLocaleUpperCase() + sentence.slice(1);
}

/** The cells of now. In the "Needs you" state, its goals say how many stopped today. */
const nowCells = computed<ModelCell[]>(() =>
	modelCells(nowNumbers.value).map((cell) =>
		cell.id === 'goals' && needsYou.value
			? { ...cell, delta: { kind: 'stopped', count: 1 }, tone: 'worse' }
			: cell,
	),
);

/** At launch and now. At launch hides when the agent still runs the model it launched with. */
const baselineRows = computed<ModelTableRow[]>(() => [
	...(SAMPLE_LAUNCH_MODEL.id === SAMPLE_NOW_MODEL.id
		? []
		: [
				{
					id: LAUNCH_ID,
					kind: 'launch' as const,
					label: i18n.baseText('agentQuality.landing.atLaunch'),
					model: SAMPLE_LAUNCH_MODEL.id,
					cells: modelCells(launchNumbers),
				},
			]),
	{
		id: NOW_ID,
		kind: 'now',
		label: i18n.baseText('agentQuality.landing.now'),
		model: SAMPLE_NOW_MODEL.id,
		cells: nowCells.value,
	},
]);

const suggestionRows = computed<ModelTableRow[]>(() => {
	const suggested = suggestedModel.value;
	if (!suggested) return [];
	const cells = modelCells(numbersOf(suggested), nowNumbers.value);
	return [
		{
			id: suggested.id,
			kind: 'model',
			label: i18n.baseText('agentQuality.models.role.suggestion'),
			model: suggested.id,
			cells,
			wins: winners.value[suggested.id],
			summary: summaryOf(cells),
			openable: true,
			applied: appliedId.value === suggested.id,
		},
	];
});

/** The reason a replay failed. GYM FAKE: the provider of the model has no credential. */
function failedReason(model: SampleModel): string {
	const provider = model.model.slice(0, model.model.indexOf('/'));
	return i18n.baseText('agentQuality.models.failed.credential', {
		interpolate: { provider: provider.charAt(0).toLocaleUpperCase() + provider.slice(1) },
	});
}

const triedRows = computed<ModelTableRow[]>(() =>
	tried.value.map((own) => {
		const done = own.done.value;
		const failed = own.failed.value;
		const cells = done ? modelCells(numbersOf(own.model), nowNumbers.value) : [];
		return {
			id: own.model.id,
			kind: 'model',
			label: own.model.id,
			cells,
			wins: done ? winners.value[own.model.id] : undefined,
			summary: done ? summaryOf(cells) : undefined,
			openable: done,
			removable: true,
			applied: appliedId.value === own.model.id,
			failed: failed ? failedReason(own.model) : undefined,
			running:
				done || failed
					? undefined
					: i18n.baseText('agentQuality.models.replaying', {
							adjustToNumber: SAMPLE_EXAMPLES.length,
							interpolate: { count: String(SAMPLE_EXAMPLES.length) },
						}),
			// The tile stays after the run, so its card can close with the content still in it.
			run: {
				open: !done && !failed,
				title: i18n.baseText('agentQuality.models.replayTitle', {
					interpolate: { model: own.model.id },
				}),
				phase: own.tile.phase.value,
				lines: tileLines(own),
				focusLineId: own.tile.focusLineId.value,
				startedAt: own.tile.startedAt.value,
			},
		};
	}),
);

// ---------------------------------------------------------------------------
// The selected row
// ---------------------------------------------------------------------------

/** The row you picked. Until then, our suggestion, or now when there is none. */
const selectedId = ref<string | null>(null);
const selectedModel = computed(() =>
	finished.value.find((model) => model.id === (selectedId.value ?? suggestedModel.value?.id)),
);
const shownSelectedId = computed(() => selectedModel.value?.id ?? NOW_ID);

function select(id: string) {
	selectedId.value = id;
}

const switchTitle = (model: string) =>
	i18n.baseText('agentQuality.landing.row.model', { interpolate: { model } });

function openConversation() {
	sidePane.open({
		title: SAMPLE_NEED_FAILURE.title,
		transcript: sampleTranscript(SAMPLE_NEED_FAILURE.exampleId, false),
	});
}

// ---------------------------------------------------------------------------
// Apply to draft
// ---------------------------------------------------------------------------

/**
 * Sets the agent's model, as the model picker of the Build tab does: the model, and the settings
 * that depend on what the new model supports. The builder saves the config as for any other edit.
 * A comparison names `provider/model@credentialId`. A sample model has no credential, so it keeps
 * the agent's credential when the provider stays the same.
 */
function applyModel(modelKey: string): boolean {
	const at = modelKey.lastIndexOf('@');
	const slash = modelKey.indexOf('/');
	if (slash < 0) return false;
	const provider = modelKey.slice(0, slash);
	const modelName = sanitizeModelId(provider, modelKey.slice(slash + 1, at < 0 ? undefined : at));
	const model = `${provider}/${modelName}`;
	const sameProvider = props.config?.model?.startsWith(`${provider}/`) ?? false;
	const credential =
		at < 0 ? (sameProvider ? props.config?.credential : null) : modelKey.slice(at + 1);
	const capabilities = resolveModelCapabilities(model);
	const webSearchChanges = normalizeWebSearchForModelChange(
		props.config ?? null,
		capabilities.webSearch,
	);
	const webSearchConfig =
		'config' in webSearchChanges ? webSearchChanges.config : props.config?.config;
	const promptCachingChanges = normalizePromptCachingForModelChange(
		webSearchConfig,
		capabilities.promptCaching,
	);
	const normalizedConfig =
		'config' in promptCachingChanges ? promptCachingChanges.config : webSearchConfig;
	const reasoningChanges = normalizeReasoningForModelChange(
		normalizedConfig,
		catalog.value[provider]?.models[modelName]?.reasoning,
	);
	emit('update:config', {
		model,
		credential: credential ?? undefined,
		...webSearchChanges,
		...promptCachingChanges,
		...reasoningChanges,
	});
	return true;
}

/** What the History row says about a switch, from the same cells as its row. */
function historyResultOf(model: SampleModel): HistoryResult {
	const parts = switchParts(modelCells(numbersOf(model), nowNumbers.value));
	const goals = parts?.find((part) => part.kind === 'goals')?.delta;
	if (goals?.kind === 'goals') return goals.direction === 'more' ? 'higherGoals' : 'lowerGoals';
	const money = parts?.find((part) => part.kind !== 'goals');
	if (money?.delta.kind === 'percent' && money.delta.direction === 'down') {
		return money.kind === 'time' ? 'faster' : 'lowerCost';
	}
	return 'noChange';
}

/** What Undo puts back: the parts of the config that Apply to draft can change. */
interface UndoApply {
	modelId: string;
	config: Partial<AgentJsonConfig>;
	savedId: string;
	decided?: string;
}
const lastApply = shallowRef<UndoApply | null>(null);

/**
 * Applies a change and records it in the History as used. From a comparison, it says so in a
 * toast and goes back to the rows. From a row, the row says so, with Undo.
 */
async function applyTry(change: AppliedTry, from: 'comparison' | 'row' = 'comparison') {
	const before: Partial<AgentJsonConfig> = {
		model: props.config?.model,
		credential: props.config?.credential,
		config: props.config?.config,
		providerTools: props.config?.providerTools,
	};
	if (!applyModel(change.modelKey)) return;
	const saved = tries.record(change);
	// Applying the suggested model decides the suggestion too.
	const facts = quality.suggestion.value;
	const decided =
		facts && sampleModel(facts.modelId)?.model === change.modelKey ? facts.modelId : undefined;
	if (decided) quality.decide(decided, 'used');
	if (from === 'row') {
		lastApply.value = {
			modelId: change.sourceReportId,
			config: before,
			savedId: saved.id,
			decided,
		};
		appliedId.value = change.sourceReportId;
		return;
	}
	toast.showMessage({
		type: 'success',
		title: i18n.baseText('agentQuality.applied', { interpolate: { model: change.model } }),
	});
	await router.replace({
		query: {
			...route.query,
			change: undefined,
			[COMPARISON_QUERY_PARAM]: undefined,
			candidate: undefined,
			from: undefined,
		},
	});
}

function onApply() {
	const model = selectedModel.value;
	if (!model) return;
	void applyTry(
		{
			type: 'model',
			modelKey: model.model,
			model: model.id,
			sourceReportId: model.id,
			result: historyResultOf(model),
		},
		'row',
	);
}

/** Puts the model of the draft back, and the suggestion waits for a decision again. */
function onUndo() {
	const last = lastApply.value;
	if (last && last.modelId === appliedId.value) {
		emit('update:config', last.config);
		tries.forget(last.savedId);
		if (last.decided) quality.decide(last.decided, 'undecided');
	}
	lastApply.value = null;
	appliedId.value = null;
}

// ---------------------------------------------------------------------------
// A model's own page
// ---------------------------------------------------------------------------

const openChange = computed(() => {
	const model = sampleModel(openChangeId.value ?? undefined);
	if (!model) return null;
	const now = nowNumbers.value;
	return {
		id: model.id,
		title: switchTitle(model.id),
		modelFrom: SAMPLE_NOW_MODEL.id,
		modelTo: model.id,
		why: model.why,
		ratio: { cost: model.costUsd / now.costUsd, time: model.durationMs / now.durationMs },
		flips: model.flips,
		spread: model.spread,
	};
});
</script>

<template>
	<div :class="$style.root">
		<AgentModelComparisonReport
			v-if="openComparisonId"
			:key="openComparisonId"
			:project-id="projectId"
			:agent-id="agentId"
			:comparison-id="openComparisonId"
			:initial-candidate-key="queryString('candidate')"
			:arrived-from="arrivedFrom"
			@back="closeComparison"
			@apply="applyTry"
		/>

		<AgentQualityChangeDetail
			v-else-if="openChange"
			:key="openChange.id"
			:title="openChange.title"
			:model-from="openChange.modelFrom"
			:model-to="openChange.modelTo"
			:why="openChange.why"
			:ratio="openChange.ratio"
			:flips="openChange.flips"
			:spread="openChange.spread"
			@back="setChange(null)"
		/>

		<div v-else :class="$style.home" data-test-id="agent-quality-home">
			<AgentQualityLanding
				:baseline-rows="baselineRows"
				:suggestion-rows="suggestionRows"
				:tried-rows="triedRows"
				:state="slotState"
				:check-run="checkRun"
				:selected-id="shownSelectedId"
				:try-options="tryOptions"
				:needs-you="needsYou"
				@select="select"
				@open="setChange"
				@remove="removeModel"
				@apply="onApply"
				@undo="onUndo"
				@retry="retryModel"
				@try-model="tryModel"
				@open-conversation="openConversation"
			/>
		</div>
	</div>
</template>

<style module lang="scss">
// The tab panel sets the padding and the gap between cards, as on the other builder tabs.
.root,
.home {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--lg);
	width: 100%;
}
</style>

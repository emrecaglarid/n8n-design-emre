<script setup lang="ts">
/**
 * The agent's Improve tab. Top to bottom: the models as rows with the metrics as columns (At
 * launch, now, our suggestion, and the models you tried), one callout about the selected row, and
 * the history of changes. A model's name opens its own page in the tab, from the `change` query.
 * A saved comparison opens from the `comparison` query; `from` says where the builder came from.
 *
 * GYM FAKE: every number comes from `utils/qualitySample.ts`, the same on any instance. A model you
 * try replays the examples in a run tile on a timer, then fills its row. `?quality=need|good` and
 * `?suggestions=none` pick the other states of the tab, for reviews and screenshots.
 */
import { useToast } from '@n8n/composables/useToast';
import { N8nText } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';
import { useNow } from '@vueuse/core';
import { computed, onBeforeUnmount, ref, shallowRef, type Ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { convertToDisplayDate } from '@/app/utils/formatters/dateFormatter';
import { useAgentQualityLocalStore } from '@/features/agents/agentQualityLocal.store';
import AgentPanelHeader from '@/features/agents/components/AgentPanelHeader.vue';
import AgentModelComparisonReport from '@/features/agents/components/AgentModelComparisonReport.vue';
import AgentQualityLanding from '@/features/agents/components/quality/AgentQualityLanding.vue';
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
	landingPanelState,
	metricWinners,
	modelCells,
	relativeDay,
	switchParts,
	type LandingMetricId,
	type ModelCell,
	type ModelNumbers,
	type SwitchPart,
} from '@/features/agents/utils/quality-landing';
import {
	SAMPLE_EXAMPLES,
	SAMPLE_HISTORY,
	SAMPLE_MODELS,
	SAMPLE_NEED_FAILURE,
	SAMPLE_NOW_MODEL,
	sampleModel,
	sampleReplaySteps,
	sampleTranscript,
	type QualityHistoryEntry,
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
const local = useAgentQualityLocalStore();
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

/** GYM FAKE: `?suggestions=none` shows the tab with no suggestion. */
const suggestedModel = computed<SampleModel | undefined>(() => {
	if (queryString('suggestions') === 'none') return undefined;
	const fixture = queryString('quality');
	if (fixture === 'good' || fixture === 'need') return undefined;
	return sampleModel(quality.suggestion.value?.modelId);
});

const state = computed(() =>
	landingPanelState(queryString('quality'), Boolean(suggestedModel.value)),
);
const needsYou = computed(() => state.value === 'need');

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
	stop: () => void;
}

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
function playTile(own: Omit<TriedModel, 'stop'>) {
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
	at(last + TILE_SETTLE_MS, () => (own.done.value = true));
	return () => {
		for (const timer of timers) clearTimeout(timer);
		timers.clear();
	};
}

/** The lines of a tile: one lane for each example, each with its own time. */
const clock = useNow({ interval: 250 });
function tileLines(own: TriedModel): AgentRunLineData[] {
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
	const tile = useAgentRunTile(
		SAMPLE_EXAMPLES.map((example) => ({ id: example.id, label: example.title })),
	);
	const own = { model, tile, times: ref<Record<string, LaneTime>>({}), done: ref(false) };
	tried.value = [...tried.value, { ...own, stop: playTile(own) }];
}

function removeModel(id: string) {
	tried.value.find((own) => own.model.id === id)?.stop();
	tried.value = tried.value.filter((own) => own.model.id !== id);
	if (selectedId.value === id) selectedId.value = null;
}

onBeforeUnmount(() => {
	for (const own of tried.value) own.stop();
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

const WIN_KEYS: Record<
	LandingMetricId,
	'agentQuality.models.win.goals' | 'agentQuality.models.win.cost' | 'agentQuality.models.win.time'
> = {
	goals: 'agentQuality.models.win.goals',
	cost: 'agentQuality.models.win.cost',
	time: 'agentQuality.models.win.time',
};

const winners = computed(() =>
	metricWinners([
		{ id: NOW_ID, numbers: nowNumbers.value },
		...finished.value.map((model) => ({ id: model.id, numbers: numbersOf(model) })),
	]),
);

function winsOf(id: string): string | undefined {
	const wins = winners.value[id];
	return wins?.length
		? wins.map((metric) => i18n.baseText(WIN_KEYS[metric])).join(', ')
		: undefined;
}

/** The cells of now. In the "Needs you" state, its goals say how many stopped today. */
const nowCells = computed<ModelCell[]>(() =>
	modelCells(nowNumbers.value).map((cell) =>
		cell.id === 'goals' && needsYou.value
			? { ...cell, delta: { kind: 'stopped', count: 1 }, tone: 'worse' }
			: cell,
	),
);

const rows = computed<ModelTableRow[]>(() => {
	const list: ModelTableRow[] = [
		{
			id: LAUNCH_ID,
			kind: 'launch',
			name: i18n.baseText('agentQuality.landing.atLaunch'),
			cells: modelCells(launchNumbers),
		},
		{
			id: NOW_ID,
			kind: 'now',
			name: SAMPLE_NOW_MODEL.id,
			tag: i18n.baseText('agentQuality.landing.now'),
			wins: winsOf(NOW_ID),
			cells: nowCells.value,
		},
	];
	const suggested = suggestedModel.value;
	if (suggested) {
		list.push({
			id: suggested.id,
			kind: 'model',
			name: suggested.id,
			tag: i18n.baseText('agentQuality.landing.suggested'),
			wins: winsOf(suggested.id),
			cells: modelCells(numbersOf(suggested), nowNumbers.value),
			openable: true,
		});
	}
	for (const own of tried.value) {
		const done = own.done.value;
		list.push({
			id: own.model.id,
			kind: 'model',
			name: own.model.id,
			wins: done ? winsOf(own.model.id) : undefined,
			cells: done ? modelCells(numbersOf(own.model), nowNumbers.value) : [],
			openable: done,
			removable: true,
			running: done
				? undefined
				: i18n.baseText('agentQuality.models.replaying', {
						adjustToNumber: SAMPLE_EXAMPLES.length,
						interpolate: { count: String(SAMPLE_EXAMPLES.length) },
					}),
			// The tile stays after the run, so its card can close with the content still in it.
			run: {
				open: !done,
				title: i18n.baseText('agentQuality.models.replayTitle', {
					interpolate: { model: own.model.id },
				}),
				phase: own.tile.phase.value,
				lines: tileLines(own),
				focusLineId: own.tile.focusLineId.value,
				startedAt: own.tile.startedAt.value,
			},
		});
	}
	return list;
});

// ---------------------------------------------------------------------------
// The selected row and its callout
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

function partText(part: SwitchPart): string {
	const { delta } = part;
	if (part.kind === 'goals') {
		if (delta.kind !== 'goals') return i18n.baseText('agentQuality.models.part.sameGoals');
		return i18n.baseText(
			delta.direction === 'more'
				? 'agentQuality.models.part.moreGoals'
				: 'agentQuality.models.part.fewerGoals',
			{ adjustToNumber: delta.count, interpolate: { count: String(delta.count) } },
		);
	}
	if (delta.kind !== 'percent') {
		return i18n.baseText(
			part.kind === 'cost'
				? 'agentQuality.models.part.sameCost'
				: 'agentQuality.models.part.sameTime',
		);
	}
	const percent = { interpolate: { percent: String(delta.percent) } };
	if (part.kind === 'cost') {
		return i18n.baseText(
			delta.direction === 'down'
				? 'agentQuality.models.part.cheaper'
				: 'agentQuality.models.part.pricier',
			percent,
		);
	}
	return i18n.baseText(
		delta.direction === 'down'
			? 'agentQuality.models.part.faster'
			: 'agentQuality.models.part.slower',
		percent,
	);
}

/** "81% cheaper, same goals on your examples". */
function switchSentence(model: SampleModel): string | undefined {
	const parts = switchParts(modelCells(numbersOf(model), nowNumbers.value));
	if (!parts) return undefined;
	const text = i18n.baseText('agentQuality.models.summary', {
		interpolate: { first: partText(parts[0]), second: partText(parts[1]) },
	});
	return text.charAt(0).toUpperCase() + text.slice(1);
}

const calloutTitle = computed(() => {
	if (selectedModel.value) return switchTitle(selectedModel.value.id);
	if (needsYou.value) {
		return i18n.baseText('agentQuality.landing.needsYouLine', {
			interpolate: { title: SAMPLE_NEED_FAILURE.title },
		});
	}
	return i18n.baseText('agentQuality.models.keep', { interpolate: { model: SAMPLE_NOW_MODEL.id } });
});

const calloutText = computed(() => {
	if (selectedModel.value) return switchSentence(selectedModel.value);
	return needsYou.value ? undefined : i18n.baseText('agentQuality.models.keepLine');
});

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

/** Applies a change, records it in the History as used, and goes back to the rows. */
async function applyTry(change: AppliedTry) {
	if (!applyModel(change.modelKey)) return;
	tries.record(change);
	// Applying the suggested model decides the suggestion too.
	const facts = quality.suggestion.value;
	if (facts && sampleModel(facts.modelId)?.model === change.modelKey) {
		quality.decide(facts.modelId, 'used');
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
	void applyTry({
		type: 'model',
		modelKey: model.model,
		model: model.id,
		sourceReportId: model.id,
		result: historyResultOf(model),
	});
	selectedId.value = null;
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

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

const TYPE_KEYS = {
	model: 'agentQuality.landing.history.type.model',
	published: 'agentQuality.landing.history.published',
} as const;

const RESULTS = {
	lowerCost: { key: 'agentQuality.landing.history.result.lowerCost', tone: 'better' },
	higherGoals: { key: 'agentQuality.landing.history.result.higherGoals', tone: 'better' },
	faster: { key: 'agentQuality.landing.history.result.faster', tone: 'better' },
	lowerGoals: { key: 'agentQuality.landing.history.result.lowerGoals', tone: 'worse' },
	noChange: { key: 'agentQuality.landing.history.result.noChange', tone: 'same' },
} as const;

const STATUS_KEYS = {
	used: 'agentQuality.landing.status.used',
	kept: 'agentQuality.landing.status.kept',
	discarded: 'agentQuality.landing.status.discarded',
	saved: 'agentQuality.landing.status.saved',
} as const;

/** Applied models first: they are the newest, and they are the builder's own. */
const history = computed<QualityHistoryEntry[]>(() => [
	...tries.saved.value.map((entry) => ({
		id: entry.id,
		at: entry.at,
		type: 'model' as const,
		model: entry.model,
		result: entry.result,
		status: 'used' as const,
		applied: true,
	})),
	// A suggestion that waits for you is in the rows, so it is not in the history. It also leaves
	// the list once it is decided: the applied row above replaces it.
	...SAMPLE_HISTORY.filter(
		(entry) =>
			entry.status !== 'pending' ||
			(state.value !== 'suggestion' &&
				(!entry.model || local.decisionFor(entry.model) === 'undecided')),
	),
]);

function dateText(at: string): string {
	const day = relativeDay(at);
	if (day.kind === 'today') return i18n.baseText('agentQuality.landing.history.today');
	if (day.kind === 'yesterday') return i18n.baseText('agentQuality.landing.history.yesterday');
	if (day.kind === 'daysAgo') {
		return i18n.baseText('agentQuality.landing.history.daysAgo', {
			interpolate: { count: String(day.days) },
		});
	}
	return convertToDisplayDate(at).date;
}

function detailText(entry: QualityHistoryEntry): string {
	if (!entry.model) return '';
	return i18n.baseText(
		entry.applied ? 'agentQuality.landing.history.switched' : 'agentQuality.landing.history.trying',
		{ interpolate: { model: entry.model } },
	);
}

/** A waiting change: kept while all is good, still testing while an example needs you. */
function statusText(entry: QualityHistoryEntry): string {
	if (!entry.status) return '';
	if (entry.status === 'pending') {
		if (state.value === 'good') return i18n.baseText(STATUS_KEYS.kept);
		return i18n.baseText(
			state.value === 'suggestion'
				? 'agentQuality.landing.status.waiting'
				: 'agentQuality.landing.status.testing',
		);
	}
	return i18n.baseText(STATUS_KEYS[entry.status]);
}

/** A model swap opens the model's page. */
const canOpen = (entry: QualityHistoryEntry) => Boolean(sampleModel(entry.model));

function openRow(entry: QualityHistoryEntry) {
	if (canOpen(entry) && entry.model) void setChange(entry.model);
}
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
				:rows="rows"
				:selected-id="shownSelectedId"
				:callout-title="calloutTitle"
				:callout-text="calloutText"
				:can-apply="Boolean(selectedModel)"
				:try-options="tryOptions"
				:needs-you="needsYou && !selectedModel"
				@select="select"
				@open="setChange"
				@remove="removeModel"
				@apply="onApply"
				@try-model="tryModel"
				@open-conversation="openConversation"
			/>

			<!-- A new section: a title, then a plain list in the style of the Sessions list. -->
			<section :class="$style.past" aria-labelledby="agent-quality-history-title">
				<AgentPanelHeader
					header-id="agent-quality-history-title"
					:title="i18n.baseText('agentQuality.landing.history')"
				/>
				<ul :class="$style.history" data-test-id="agent-quality-history">
					<li
						v-for="entry in history"
						:key="entry.id"
						:class="[$style.historyRow, { [$style.clickable]: canOpen(entry) }]"
						:data-type="entry.type"
						data-test-id="agent-quality-history-row"
					>
						<component
							:is="canOpen(entry) ? 'button' : 'span'"
							:type="canOpen(entry) ? 'button' : undefined"
							:class="[$style.change, { [$style.changeButton]: canOpen(entry) }]"
							@click="openRow(entry)"
						>
							<N8nText
								step="sm"
								color="text-dark"
								:bold="entry.type !== 'published'"
								:class="$style.noShrink"
								>{{ i18n.baseText(TYPE_KEYS[entry.type]) }}</N8nText
							>
							<N8nText
								v-if="entry.type !== 'published'"
								step="sm"
								color="text-light"
								:class="$style.detail"
								>{{ detailText(entry) }}</N8nText
							>
						</component>
						<N8nText
							step="sm"
							:class="[$style.end, entry.result && $style[RESULTS[entry.result].tone]]"
							:data-tone="entry.result ? RESULTS[entry.result].tone : undefined"
							data-test-id="agent-quality-history-result"
							>{{ entry.result ? i18n.baseText(RESULTS[entry.result].key) : '' }}</N8nText
						>
						<N8nText step="sm" color="text-light" :class="$style.end">{{
							statusText(entry)
						}}</N8nText>
						<N8nText step="sm" bold color="text-light" :class="[$style.end, $style.date]">{{
							dateText(entry.at)
						}}</N8nText>
					</li>
				</ul>
			</section>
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

// The DS success text token: 4.5:1 or more on the surface in light and dark.
.better {
	color: var(--text-color--success);
}

.worse {
	color: var(--text-color--danger);
}

.same {
	color: var(--text-color--subtle);
}

// About 40px from the callout to the title (the 24px gap of the tab, and 16px more), so it reads
// as a new section. The title sits 16px over its card, as in a panel.
.past {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--sm);
	margin-top: var(--spacing--sm);
}

// The list of the Sessions tab (AgentSessionsListView, AgentSessionListItem): a white card with an
// outline and a 2px inset, 48px rows with the radius of the card inside it, no dividers, and a
// muted bold date. The rows share one grid, so the result, the status and the date line up.
.history {
	display: grid;
	grid-template-columns: minmax(0, 1fr) repeat(3, max-content);
	margin: 0;
	padding: var(--spacing--5xs);
	list-style: none;
	border-radius: calc(var(--radius) + var(--spacing--5xs));
	outline: var(--border);
	background-color: var(--background--surface);
	box-shadow: var(--shadow--xs);
}

.historyRow {
	position: relative;
	display: grid;
	grid-column: 1 / -1;
	grid-template-columns: subgrid;
	align-items: center;
	column-gap: var(--spacing--sm);
	height: var(--height--2xl);
	padding-inline: var(--spacing--xs);
	border: var(--border-width) solid transparent;
	border-radius: var(--radius);
}

// The type, then what changed, on one line. The detail truncates first.
.change {
	display: flex;
	align-items: baseline;
	gap: var(--spacing--2xs);
	min-width: 0;
}

.noShrink {
	flex-shrink: 0;
}

.detail {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.end {
	white-space: nowrap;
}

.date {
	min-width: 5rem;
	text-align: end;
	font-variant-numeric: tabular-nums;
}

// A row that opens: the button covers the row, as the link of a session row does.
.changeButton {
	padding: 0;
	border: none;
	background: none;
	font: inherit;
	text-align: start;
	cursor: pointer;
	outline: 0;

	&::after {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: inherit;
	}
}

.clickable {
	&:hover {
		background-color: var(--background--hover);
	}

	&:has(.changeButton:focus-visible) {
		outline: var(--focus--border-width) solid var(--focus--border-color);
	}
}
</style>

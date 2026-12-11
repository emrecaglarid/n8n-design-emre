/**
 * Turns a model comparison report into run tiles: one tile for each gold case, one agent line for
 * each model.
 *
 * The backend exposes no step events while a run goes on. A running run shows "Thinking…" and the
 * elapsed time that this page measured. When a run ends, its replay session is real: the tile reads
 * it and plays its steps back (real text, sped-up timing). A short "Checking…" follows, then the
 * verdicts land. A run that ended before the page opened shows its verdict and its last reply at once.
 *
 * Every tile uses the columns layout from the start: one column for each model.
 *
 * The backend keeps the goal of each gold case and the reason of each verdict, but does not send
 * them to the editor. Until it does, a finished tile drops its user line (there is no "Wanted:" goal
 * to show), and the verdict line shows the last reply of the agent instead of the reason.
 */
import type {
	ModelComparisonCaseRow,
	ModelComparisonCaseRun,
	ModelComparisonReport,
} from '@n8n/api-types';
import { useI18n } from '@n8n/i18n';
import { computed, onScopeDispose, ref, watch, type Ref } from 'vue';

import type {
	AgentRunLineData,
	AgentRunLineKind,
	AgentRunPhase,
} from '@/features/agents/components/runs/agentRunTile.types';
import { endedSame } from '@/features/agents/components/runs/agentRunTile.utils';
import { USER_LINE_ID } from '@/features/agents/components/runs/useAgentRunTile';
import { shortCaseTitle } from '@/features/agents/utils/case-title';
import type { ThreadDetail } from '@/features/agents/composables/useAgentThreadsApi';

/** Time between two played-back steps of a finished session: long enough to read one line. */
const PLAYBACK_STEP_MS = 900;
/** The longest reason that a line shows. The line ends with an ellipsis after it. */
const REASON_MAX_LENGTH = 160;
/** How long a watched row shows "Checking…" before its verdicts land. */
const CHECKING_MS = 700;

export interface SessionStep {
	role: 'user' | 'agent';
	kind: 'user' | 'tool' | 'agent';
	text: string;
	step: number;
}

export interface ComparisonRunTile {
	id: string;
	title: string;
	phase: AgentRunPhase;
	lines: AgentRunLineData[];
	focusLineId: string | undefined;
	startedAt: number | undefined;
	/** The replay session of each line, by line id, so a click can open it. */
	sessionByLine: Record<string, string>;
	/** How long each model's session ran, by line id, once the session is read. */
	durationByLine: Record<string, number>;
	/** Finished, and every model ended the same way. The list moves the row to the end. */
	same: boolean;
	/** The page watched this row run, so its finish animates. */
	animate: boolean;
}

const FINISHED_RUN = new Set(['completed', 'failed', 'cancelled']);
const FINISHED_COMPARISON = new Set(['completed', 'failed', 'cancelled']);

/** The first line of a reply, without markdown marks, for one line of a tile. */
export function plainReason(text: string): string {
	const firstLine =
		text
			.replace(/[*_`#>]/g, '')
			.split('\n')
			.map((line) => line.trim())
			.find((line) => line.length > 0) ?? '';
	return firstLine.length > REASON_MAX_LENGTH
		? `${firstLine.slice(0, REASON_MAX_LENGTH - 1)}…`
		: firstLine;
}

/** The user messages, tool calls and replies of a session, in order. Internal tools are left out. */
export function sessionSteps(
	detail: ThreadDetail,
	usedTool: (tool: string) => string,
): SessionStep[] {
	const steps: SessionStep[] = [];
	const push = (step: Omit<SessionStep, 'step'>) => steps.push({ ...step, step: steps.length });
	for (const execution of detail.executions) {
		if (execution.userMessage) push({ role: 'user', kind: 'user', text: execution.userMessage });
		for (const item of execution.timeline ?? []) {
			if (item.type === 'tool-call' && typeof item.name === 'string' && !item.name.includes('.')) {
				push({ role: 'agent', kind: 'tool', text: usedTool(item.name.replace(/_/g, ' ')) });
			} else if (item.type === 'text' && typeof item.content === 'string' && item.content.trim()) {
				push({ role: 'agent', kind: 'agent', text: plainReason(item.content) });
			}
		}
	}
	return steps;
}

function verdictKind(run: ModelComparisonCaseRun): AgentRunLineKind {
	if (run.status === 'failed') return 'failed';
	if (run.status === 'cancelled') return 'inconclusive';
	return run.verdict ?? 'inconclusive';
}

function shortModel(model: string): string {
	return model.split('/').pop() ?? model;
}

export function useComparisonRunTiles(
	report: Ref<ModelComparisonReport | undefined>,
	loadSession: (sessionId: string) => Promise<ThreadDetail>,
	/** The models to show, baseline first. All the models of the report when not set. */
	modelKeys?: Ref<readonly string[] | undefined>,
) {
	const i18n = useI18n();
	const thinking = i18n.baseText('agentRunTile.line.thinking');
	const waiting = i18n.baseText('agentRunTile.line.waiting');
	const usedTool = (tool: string) =>
		i18n.baseText('agentRunTile.line.usedTool', { interpolate: { tool } });

	const sessions = ref<Record<string, SessionStep[]>>({});
	/** The run time of each read session, from its executions. */
	const durations = ref<Record<string, number>>({});
	/** Runs that this page saw running. Only these play their session back. */
	const seenRunning = ref<Record<string, true>>({});
	/** The step that a playing run shows, by run id. Gone when the playback ends. */
	const playback = ref<Record<string, number>>({});
	const rowStartedAt = ref<Record<string, number>>({});
	const lastChanged = ref<Record<string, string>>({});
	/** Rows that show "Checking…" now, and rows that already did. */
	const checking = ref<Record<string, true>>({});
	const checked = new Set<string>();
	const loading = new Set<string>();
	const timers = new Set<ReturnType<typeof setInterval>>();

	function play(row: ModelComparisonCaseRow, modelKey: string, run: ModelComparisonCaseRun) {
		const steps = run.sessionId ? sessions.value[run.sessionId] : undefined;
		if (!steps?.length) return;
		playback.value = { ...playback.value, [run.runId]: 0 };
		const timer = setInterval(() => {
			const next = (playback.value[run.runId] ?? 0) + 1;
			const step = steps[next];
			if (!step) {
				clearInterval(timer);
				timers.delete(timer);
				const { [run.runId]: _done, ...rest } = playback.value;
				playback.value = rest;
				lastChanged.value = { ...lastChanged.value, [row.originalThreadId]: modelKey };
				return;
			}
			playback.value = { ...playback.value, [run.runId]: next };
			lastChanged.value = {
				...lastChanged.value,
				[row.originalThreadId]: step.role === 'user' ? USER_LINE_ID : modelKey,
			};
		}, PLAYBACK_STEP_MS);
		timers.add(timer);
	}

	async function fetchSession(
		row: ModelComparisonCaseRow,
		modelKey: string,
		run: ModelComparisonCaseRun,
	) {
		const sessionId = run.sessionId;
		if (!sessionId || sessions.value[sessionId] || loading.has(sessionId)) return;
		loading.add(sessionId);
		try {
			const detail = await loadSession(sessionId);
			sessions.value = { ...sessions.value, [sessionId]: sessionSteps(detail, usedTool) };
			durations.value = {
				...durations.value,
				[sessionId]: detail.executions.reduce(
					(sum, execution) => sum + (execution.duration ?? 0),
					0,
				),
			};
			if (seenRunning.value[run.runId]) play(row, modelKey, run);
		} catch {
			// The line keeps the verdict without a reason. A failed read is not worth a message.
			sessions.value = { ...sessions.value, [sessionId]: [] };
		} finally {
			loading.delete(sessionId);
		}
	}

	watch(
		report,
		(value) => {
			if (!value) return;
			for (const row of value.cases) {
				for (const [modelKey, runs] of Object.entries(row.byModel)) {
					const run = runs[0];
					if (!run) continue;
					if (run.status === 'running') {
						if (!seenRunning.value[run.runId]) {
							seenRunning.value = { ...seenRunning.value, [run.runId]: true };
							lastChanged.value = { ...lastChanged.value, [row.originalThreadId]: modelKey };
						}
						if (rowStartedAt.value[row.originalThreadId] === undefined) {
							rowStartedAt.value = { ...rowStartedAt.value, [row.originalThreadId]: Date.now() };
						}
					}
					if (FINISHED_RUN.has(run.status)) void fetchSession(row, modelKey, run);
				}
			}
		},
		{ immediate: true },
	);

	onScopeDispose(() => {
		for (const timer of timers) clearInterval(timer);
	});

	function agentLine(modelKey: string, label: string, run: ModelComparisonCaseRun | undefined) {
		const base = { id: modelKey, role: 'agent' as const, label, runId: run?.runId };
		if (!run || run.status === 'queued')
			return { ...base, kind: 'waiting' as const, text: waiting };
		if (run.status === 'running') return { ...base, kind: 'thinking' as const, text: thinking };
		// A watched run stays live until its session is read and played back, so it does not
		// flash its verdict first.
		if (seenRunning.value[run.runId] && run.sessionId && !sessions.value[run.sessionId])
			return { ...base, kind: 'thinking' as const, text: thinking };
		const steps = run.sessionId ? (sessions.value[run.sessionId] ?? []) : [];
		const at = playback.value[run.runId];
		if (at !== undefined) {
			const shown = steps.slice(0, at + 1).filter((step) => step.role === 'agent');
			const current = shown[shown.length - 1];
			return current
				? { ...base, kind: current.kind, text: current.text, step: current.step }
				: { ...base, kind: 'thinking' as const, text: thinking };
		}
		const lastReply = [...steps].reverse().find((step) => step.kind === 'agent');
		return {
			...base,
			kind: verdictKind(run),
			text: lastReply?.text ?? '',
			...(lastReply ? { step: lastReply.step } : {}),
		};
	}

	const shownModels = computed(() => {
		const models = report.value?.models ?? [];
		const keys = modelKeys?.value;
		return keys ? models.filter((model) => keys.includes(model.modelKey)) : models;
	});

	/** Rows that the page watched, whose runs have all finished and played back. */
	const readyRows = computed(() => {
		const value = report.value;
		if (!value) return [];
		return value.cases
			.filter((row) => {
				const runs = shownModels.value.map((model) => row.byModel[model.modelKey]?.[0]);
				return (
					runs.every((run) => run && FINISHED_RUN.has(run.status)) &&
					runs.some((run) => run && seenRunning.value[run.runId]) &&
					!runs.some((run) => run && playback.value[run.runId] !== undefined)
				);
			})
			.map((row) => row.originalThreadId);
	});

	watch(
		readyRows,
		(ids) => {
			for (const id of ids) {
				if (checked.has(id)) continue;
				checked.add(id);
				checking.value = { ...checking.value, [id]: true };
				const timer = setTimeout(() => {
					timers.delete(timer);
					const { [id]: _done, ...rest } = checking.value;
					checking.value = rest;
				}, CHECKING_MS);
				timers.add(timer);
			}
		},
		{ immediate: true },
	);

	const tiles = computed((): ComparisonRunTile[] => {
		const value = report.value;
		if (!value) return [];
		return value.cases.map((row) => {
			const sessionByLine: Record<string, string> = {};
			const durationByLine: Record<string, number> = {};
			let userText = row.caseTitle;
			let userStep: number | undefined;
			const agents = shownModels.value.map((model) => {
				const run = row.byModel[model.modelKey]?.[0];
				if (run?.sessionId) sessionByLine[model.modelKey] = run.sessionId;
				const duration = run?.sessionId ? durations.value[run.sessionId] : undefined;
				if (duration !== undefined) durationByLine[model.modelKey] = duration;
				const at = run ? playback.value[run.runId] : undefined;
				if (run?.sessionId && at !== undefined) {
					const users = (sessions.value[run.sessionId] ?? [])
						.slice(0, at + 1)
						.filter((step) => step.role === 'user');
					const latest = users[users.length - 1];
					if (latest) {
						userText = latest.text;
						userStep = latest.step;
						sessionByLine[USER_LINE_ID] = run.sessionId;
					}
				}
				return agentLine(model.modelKey, shortModel(model.model), run);
			});
			const runs = shownModels.value.map((model) => row.byModel[model.modelKey]?.[0]);
			const anyRunning = runs.some((run) => run?.status === 'running');
			const allFinished = runs.every((run) => run && FINISHED_RUN.has(run.status));
			const playing = runs.some((run) => run && playback.value[run.runId] !== undefined);
			const watched = runs.some((run) => run && seenRunning.value[run.runId]);
			let phase: AgentRunPhase;
			if (playing || anyRunning) phase = 'running';
			else if (!allFinished) phase = 'queued';
			else if (checking.value[row.originalThreadId]) phase = 'checking';
			// A row that the page watched keeps its live finish. A row that was over before stays quiet.
			else if (watched) phase = 'done';
			else phase = 'ended';
			const finished = phase === 'done' || phase === 'ended';
			// While the row runs, the user line shows the latest user message (the first one is the
			// case title). A finished row would show "Wanted: <goal>", but the goal is not sent.
			const lines: AgentRunLineData[] = [
				...(finished
					? []
					: [
							{
								id: USER_LINE_ID,
								role: 'user' as const,
								kind: 'user' as const,
								text: userText,
								...(userStep !== undefined ? { step: userStep } : {}),
							},
						]),
				...agents,
			];
			return {
				id: row.originalThreadId,
				// The backend sends the first user message as the title. A short name reads better.
				title: shortCaseTitle(row.caseTitle),
				phase,
				lines,
				focusLineId: phase === 'running' ? lastChanged.value[row.originalThreadId] : undefined,
				startedAt: rowStartedAt.value[row.originalThreadId],
				sessionByLine,
				durationByLine,
				same: endedSame(phase, lines),
				animate: watched,
			};
		});
	});

	/** Every row has finished, played back and checked: the block can show its numbers. */
	const settled = computed(
		() =>
			report.value !== undefined &&
			FINISHED_COMPARISON.has(report.value.status) &&
			Object.keys(playback.value).length === 0 &&
			Object.keys(checking.value).length === 0,
	);

	return { tiles, settled };
}

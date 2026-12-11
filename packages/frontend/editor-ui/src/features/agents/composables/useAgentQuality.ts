/**
 * The Improve record of one agent, for the Improve tab and the suggestion path. GYM FAKE: the
 * backend has no record of checks, models and decisions yet, so it reads the sample data of
 * `utils/qualitySample.ts`, the same on any instance. Decisions live in this browser.
 */
import type { ModelAggregate } from '@n8n/api-types';
import { computed } from 'vue';

import { useAgentQualityLocalStore } from '@/features/agents/agentQualityLocal.store';
import { landingAggregate } from '@/features/agents/utils/quality-landing';
import {
	SAMPLE_NOW_MODEL,
	SAMPLE_QUALITY,
	sampleModel,
	type QualityCheck,
	type SampleModel,
} from '@/features/agents/utils/qualitySample';

export interface QualitySuggestionFacts {
	/** The suggested model, and the key of its page. */
	modelId: string;
	reason: 'cheaper' | 'newer';
	/** When the check that found it ran. */
	at: string;
	baseline: ModelAggregate;
	candidate: ModelAggregate;
}

/** The numbers of the newest check, as a model run. */
export function nowAggregate(check: QualityCheck): ModelAggregate {
	return landingAggregate(SAMPLE_NOW_MODEL.model, {
		achieved: check.reached,
		runs: check.total,
		meanCostUsd: check.costUsd,
		meanLatencyMs: check.durationMs,
	});
}

/** A sample model as a run on the examples of the newest check. */
export function modelAggregate(model: SampleModel, total: number): ModelAggregate {
	return landingAggregate(model.model, {
		achieved: model.reached,
		runs: total,
		meanCostUsd: model.costUsd,
		meanLatencyMs: model.durationMs,
	});
}

export function useAgentQuality() {
	const local = useAgentQualityLocalStore();
	const record = SAMPLE_QUALITY;
	const latest = record.checks[record.checks.length - 1];

	/** The suggested model, decided or not: its History row reads it too. */
	const suggested = computed<QualitySuggestionFacts | null>(() => {
		const waiting = record.suggestion;
		const model = sampleModel(waiting?.modelId);
		if (!waiting || !model || !latest) return null;
		return {
			modelId: model.id,
			reason: waiting.reason,
			at: waiting.at,
			baseline: nowAggregate(latest),
			candidate: modelAggregate(model, latest.total),
		};
	});

	/** The suggestion that waits for a decision: the same item the Inbox points to. */
	const suggestion = computed<QualitySuggestionFacts | null>(() => {
		const facts = suggested.value;
		return facts && local.decisionFor(facts.modelId) === 'undecided' ? facts : null;
	});

	return {
		checks: record.checks,
		suggestion,
		suggested,
		decide: local.decide,
	};
}

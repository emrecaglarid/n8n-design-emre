import { useStorage } from '@vueuse/core';

import type { HistoryResult } from '@/features/agents/utils/comparison-format';
import { daysAgo } from '@/features/agents/utils/qualitySample';

/** What a try changes. Only a model swap runs today. */
export type TryChangeType = 'model';

/** A model the builder applied to the agent. The History lists it as "Used". */
export interface SavedTry {
	id: string;
	/** Local calendar date. */
	at: string;
	type: TryChangeType;
	modelKey: string;
	model: string;
	/** The report or the sample model that the change came from. */
	sourceReportId: string;
	result: HistoryResult;
}

export type AppliedTry = Omit<SavedTry, 'id' | 'at'>;

/**
 * The record of the models the builder applied. It lives in this browser: the backend has no
 * store for it yet.
 */
export function useTryChange(agentId: () => string) {
	const saved = useStorage<SavedTry[]>(`N8N_AGENT_QUALITY_APPLIED:${agentId()}`, []);

	function record(entry: AppliedTry): SavedTry {
		const saved_: SavedTry = { ...entry, id: `try-${Date.now()}`, at: daysAgo(0) };
		saved.value = [saved_, ...saved.value];
		return saved_;
	}

	/** Takes back a record, when the builder undoes the change. */
	function forget(id: string) {
		saved.value = saved.value.filter((entry) => entry.id !== id);
	}

	return { saved, record, forget };
}

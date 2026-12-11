import { describe, expect, it } from 'vitest';

import {
	formatChatCost,
	formatChatTime,
	improveSlotState,
	metricWinners,
	modelCells,
	relativeDay,
	switchParts,
	type ModelNumbers,
} from './quality-landing';

const now: ModelNumbers = { reached: 4, total: 5, costUsd: 0.044, durationMs: 445_000 };

describe('modelCells', () => {
	it('shows no change on a row without a model to compare with', () => {
		const cells = modelCells(now);
		expect(cells.map((cell) => cell.delta)).toEqual([null, null, null]);
		expect(cells[1].value).toEqual({ usd: 0.044 });
	});

	it('marks fewer goals as worse, and lower cost and time as better', () => {
		const [goals, cost, time] = modelCells(
			{ reached: 3, total: 5, costUsd: 0.0084, durationMs: 258_000 },
			now,
		);
		expect(goals.delta).toEqual({ kind: 'goals', direction: 'fewer', count: 1 });
		expect(goals.tone).toBe('worse');
		expect(cost.delta).toEqual({ kind: 'percent', direction: 'down', percent: 81 });
		expect(cost.tone).toBe('better');
		expect(time.tone).toBe('better');
	});

	it('calls a change that rounds to 0% the same', () => {
		const [goals, cost] = modelCells({ ...now, costUsd: 0.04401 }, now);
		expect(goals).toMatchObject({ delta: { kind: 'same' }, tone: 'same' });
		expect(cost).toMatchObject({ delta: { kind: 'same' }, tone: 'same' });
	});

	it('marks a higher cost as worse', () => {
		const [, cost] = modelCells({ ...now, costUsd: 0.061 }, now);
		expect(cost).toMatchObject({ delta: { direction: 'up', percent: 39 }, tone: 'worse' });
	});
});

describe('metricWinners', () => {
	it('gives each metric to the one row with the best value', () => {
		expect(
			metricWinners([
				{ id: 'now', numbers: now },
				{ id: 'mini', numbers: { reached: 4, total: 5, costUsd: 0.0084, durationMs: 258_000 } },
				{ id: 'sonnet', numbers: { reached: 5, total: 5, costUsd: 0.061, durationMs: 470_000 } },
			]),
		).toEqual({ mini: ['cost', 'time'], sonnet: ['goals'] });
	});

	it('names nobody on a tie, or with one row', () => {
		const twin = { id: 'twin', numbers: { ...now } };
		expect(metricWinners([{ id: 'now', numbers: now }, twin])).toEqual({});
		expect(metricWinners([{ id: 'now', numbers: now }])).toEqual({});
	});

	it('compares goals as a share of the examples', () => {
		const winners = metricWinners([
			{ id: 'now', numbers: now },
			{ id: 'few', numbers: { ...now, reached: 2, total: 2 } },
		]);
		expect(winners.few).toEqual(['goals']);
	});
});

describe('switchParts', () => {
	it('leads with the cost when the goals hold', () => {
		const parts = switchParts(modelCells({ ...now, costUsd: 0.0084 }, now));
		expect(parts?.map((part) => part.kind)).toEqual(['cost', 'goals']);
	});

	it('leads with the goals when they move', () => {
		const parts = switchParts(modelCells({ ...now, reached: 5, costUsd: 0.061 }, now));
		expect(parts?.map((part) => part.kind)).toEqual(['goals', 'cost']);
	});

	it('names the time when the cost holds and the time moves', () => {
		const parts = switchParts(modelCells({ ...now, durationMs: 200_000 }, now));
		expect(parts?.map((part) => part.kind)).toEqual(['time', 'goals']);
	});

	it('has no sentence for a row without changes', () => {
		expect(switchParts(modelCells(now))).toBeNull();
	});
});

describe('formatters', () => {
	it('pads the seconds of a long time', () => {
		expect(formatChatTime(540_000)).toBe('9m 00s');
		expect(formatChatTime(64_000)).toBe('64s');
	});

	it('keeps four decimals under a cent', () => {
		expect(formatChatCost(0.12)).toBe('$0.120');
		expect(formatChatCost(0.0089)).toBe('$0.0089');
	});
});

describe('improveSlotState', () => {
	it('lets a fixture pick the state', () => {
		expect(improveSlotState('checking', true)).toBe('checking');
		expect(improveSlotState('few-examples', true)).toBe('few');
	});

	it('shows the suggestion when there is one, else the note', () => {
		expect(improveSlotState(undefined, true)).toBe('suggestion');
		expect(improveSlotState('applied', true)).toBe('suggestion');
		expect(improveSlotState(undefined, false)).toBe('none');
		expect(improveSlotState('need', false)).toBe('none');
	});
});

describe('relativeDay', () => {
	const now = new Date(2026, 11, 9, 15, 30);

	it('names today, yesterday and the last week', () => {
		expect(relativeDay('2026-12-09', now)).toEqual({ kind: 'today' });
		expect(relativeDay('2026-12-08', now)).toEqual({ kind: 'yesterday' });
		expect(relativeDay('2026-12-02', now)).toEqual({ kind: 'daysAgo', days: 7 });
	});

	it('shows an older day as a date', () => {
		expect(relativeDay('2026-11-12', now)).toEqual({ kind: 'date' });
	});
});

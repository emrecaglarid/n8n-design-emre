import { describe, expect, it, vi } from 'vitest';
import { effectScope, ref } from 'vue';

import {
	useSameRowsLast,
	type SettlingRow,
} from '@/features/agents/components/runs/useSameRowsLast';

const rows = (same: Record<string, boolean>, animate = true): SettlingRow[] =>
	['a', 'b', 'c'].map((id) => ({ id, same: same[id] ?? false, animate }));

describe('useSameRowsLast', () => {
	it('moves a row that was already over to the end at once', () => {
		const scope = effectScope();
		const { order } = scope.run(() => useSameRowsLast(ref(rows({ a: true }, false))))!;

		expect(order.value).toEqual(['b', 'c', 'a']);
		scope.stop();
	});

	it('folds a watched row after a pause, then moves it to the end', () => {
		vi.useFakeTimers();
		const list = ref(rows({}));
		const scope = effectScope();
		const { order, folding } = scope.run(() => useSameRowsLast(list))!;

		list.value = rows({ a: true });
		return Promise.resolve().then(() => {
			expect(order.value).toEqual(['a', 'b', 'c']);
			vi.advanceTimersByTime(700);
			expect(folding.value).toEqual({ a: true });
			vi.advanceTimersByTime(340);
			expect(order.value).toEqual(['b', 'c', 'a']);
			scope.stop();
			vi.useRealTimers();
		});
	});

	it('leaves the last row where it is', () => {
		const scope = effectScope();
		const { order, folding } = scope.run(() => useSameRowsLast(ref(rows({ c: true }))))!;

		expect(order.value).toEqual(['a', 'b', 'c']);
		expect(folding.value).toEqual({});
		scope.stop();
	});
});

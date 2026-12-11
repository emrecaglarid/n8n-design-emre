import { computed, onScopeDispose, ref, watch, type Ref } from 'vue';

export interface SettlingRow {
	id: string;
	/** The row finished, and every lane ended the same way. */
	same: boolean;
	/** The page watched the row finish. It folds and moves. A row that was already over just sits at the end. */
	animate: boolean;
}

/** The pause before a same row leaves, so the reader sees its verdicts land. */
const PAUSE_MS = 700;
/** Matches the fold of `AgentRunTileList` (the snappy duration times 1.6), plus one frame. */
const FOLD_MS = 340;

/**
 * Moves rows that ended the same to the end of a comparison list, so the rows that differ end up on
 * top. A row that the page watched folds closed first, then reappears at the end.
 */
export function useSameRowsLast(rows: Ref<readonly SettlingRow[]>) {
	const moved = ref<string[]>([]);
	const folding = ref<Record<string, true>>({});
	const scheduled = new Set<string>();
	const timers = new Set<ReturnType<typeof setTimeout>>();

	function later(fn: () => void, ms: number) {
		const timer = setTimeout(() => {
			timers.delete(timer);
			fn();
		}, ms);
		timers.add(timer);
	}

	const order = computed(() => {
		const ids = rows.value.map((row) => row.id);
		const kept = moved.value.filter((id) => ids.includes(id));
		return [...ids.filter((id) => !kept.includes(id)), ...kept];
	});

	function moveToEnd(id: string) {
		moved.value = [...moved.value.filter((other) => other !== id), id];
	}

	watch(
		rows,
		(value) => {
			for (const row of value) {
				if (!row.same || scheduled.has(row.id)) continue;
				scheduled.add(row.id);
				const current = order.value;
				if (!row.animate || current[current.length - 1] === row.id) {
					moveToEnd(row.id);
					continue;
				}
				later(() => {
					folding.value = { ...folding.value, [row.id]: true };
					later(() => {
						// Move it while it is still folded. Unfold two frames later: a node that the
						// browser has just re-inserted does not run a transition.
						moveToEnd(row.id);
						requestAnimationFrame(() =>
							requestAnimationFrame(() => {
								const { [row.id]: _done, ...rest } = folding.value;
								folding.value = rest;
							}),
						);
					}, FOLD_MS);
				}, PAUSE_MS);
			}
		},
		{ immediate: true, deep: true },
	);

	onScopeDispose(() => {
		for (const timer of timers) clearTimeout(timer);
	});

	return { order, folding };
}

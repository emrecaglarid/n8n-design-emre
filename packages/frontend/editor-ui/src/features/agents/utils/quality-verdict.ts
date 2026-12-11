/** Pure helpers for the suggestion path: the cost of a candidate in words. */

/** Words for a round share of the cost, or `null` when a percent says it better. */
export function costShareKey(
	baselineUsd: number | null,
	candidateUsd: number | null,
): 'half' | 'third' | 'quarter' | 'fifth' | null {
	if (!baselineUsd || candidateUsd === null) return null;
	const share = candidateUsd / baselineUsd;
	if (share >= 0.42 && share <= 0.58) return 'half';
	if (share >= 0.28 && share < 0.42) return 'third';
	if (share >= 0.22 && share < 0.28) return 'quarter';
	if (share >= 0.15 && share < 0.22) return 'fifth';
	return null;
}

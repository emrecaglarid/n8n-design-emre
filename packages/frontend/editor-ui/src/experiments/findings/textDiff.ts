/**
 * AI Trust prototype: word-level diff of two texts, so a corrected output can
 * show what changed instead of two full copies. Words that survive from `a`
 * into `b` are unchanged; everything else in `b` is marked changed. Words that
 * were only in `a` are dropped — the reader is looking at the new text.
 */
export interface DiffSegment {
	text: string;
	changed: boolean;
}

function tokenize(text: string): string[] {
	// Keep whitespace as its own tokens so the result re-joins to the exact text.
	return text.match(/\s+|[^\s]+/g) ?? [];
}

export function diffWords(a: string, b: string): DiffSegment[] {
	const left = tokenize(a);
	const right = tokenize(b);
	const rows = left.length;
	const cols = right.length;

	// Standard LCS table on tokens; texts here are a few hundred words at most.
	const table: number[][] = Array.from({ length: rows + 1 }, () =>
		new Array<number>(cols + 1).fill(0),
	);
	for (let i = rows - 1; i >= 0; i--) {
		for (let j = cols - 1; j >= 0; j--) {
			table[i][j] =
				left[i] === right[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
		}
	}

	const segments: DiffSegment[] = [];
	const push = (text: string, changed: boolean) => {
		const last = segments[segments.length - 1];
		if (last && last.changed === changed) last.text += text;
		else segments.push({ text, changed });
	};

	let i = 0;
	let j = 0;
	while (i < rows && j < cols) {
		if (left[i] === right[j]) {
			push(right[j], false);
			i++;
			j++;
		} else if (table[i + 1][j] >= table[i][j + 1]) {
			i++;
		} else {
			push(right[j], true);
			j++;
		}
	}
	while (j < cols) push(right[j++], true);

	// Whitespace on its own never counts as a change; fold it into its neighbour.
	return segments.map((segment, index) =>
		segment.changed && segment.text.trim() === '' && index > 0
			? { ...segment, changed: segments[index - 1].changed }
			: segment,
	);
}

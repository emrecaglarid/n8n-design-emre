export type WordDiffPart = { type: 'equal' | 'added' | 'removed'; text: string };

// Above this many LCS cells the diff gives up and shows a full replace. Twin
// texts share most of their words, so the trimmed middle is usually tiny.
const MAX_LCS_CELLS = 1_000_000;

/** Splits text into words and the whitespace between them, keeping both. */
export const tokenizeWords = (text: string): string[] => text.match(/\s+|[^\s]+/g) ?? [];

const pushPart = (parts: WordDiffPart[], type: WordDiffPart['type'], text: string) => {
	if (!text) return;
	const last = parts[parts.length - 1];
	if (last?.type === type) {
		last.text += text;
	} else {
		parts.push({ type, text });
	}
};

type SequenceOp = { type: WordDiffPart['type']; text: string };

// LCS diff of two token lists, one op per token. Above the cell limit it
// gives up and returns a full replace.
const diffSequences = (before: string[], after: string[]): SequenceOp[] => {
	const n = before.length;
	const m = after.length;
	if (n * m > MAX_LCS_CELLS) {
		return [
			...before.map((text) => ({ type: 'removed' as const, text })),
			...after.map((text) => ({ type: 'added' as const, text })),
		];
	}

	// lengths[i * (m + 1) + j]: LCS length of before[i..] and after[j..].
	const width = m + 1;
	const lengths = new Uint32Array((n + 1) * width);
	for (let i = n - 1; i >= 0; i--) {
		for (let j = m - 1; j >= 0; j--) {
			lengths[i * width + j] =
				before[i] === after[j]
					? lengths[(i + 1) * width + j + 1] + 1
					: Math.max(lengths[(i + 1) * width + j], lengths[i * width + j + 1]);
		}
	}

	const ops: SequenceOp[] = [];
	let i = 0;
	let j = 0;
	while (i < n && j < m) {
		if (before[i] === after[j]) {
			ops.push({ type: 'equal', text: before[i] });
			i++;
			j++;
		} else if (lengths[(i + 1) * width + j] >= lengths[i * width + j + 1]) {
			ops.push({ type: 'removed', text: before[i++] });
		} else {
			ops.push({ type: 'added', text: after[j++] });
		}
	}
	while (i < n) ops.push({ type: 'removed', text: before[i++] });
	while (j < m) ops.push({ type: 'added', text: after[j++] });
	return ops;
};

const diffMiddle = (before: string[], after: string[], parts: WordDiffPart[]) => {
	for (const op of diffSequences(before, after)) pushPart(parts, op.type, op.text);
};

// A space that both sides share between two changed words splits one change
// into many small ones. Fold it in, so each change reads as one removed run
// followed by one added run.
const mergeChangeRuns = (parts: WordDiffPart[]): WordDiffPart[] => {
	const merged: WordDiffPart[] = [];
	let removed = '';
	let added = '';
	const flush = () => {
		pushPart(merged, 'removed', removed);
		pushPart(merged, 'added', added);
		removed = '';
		added = '';
	};
	parts.forEach((part, index) => {
		const inRun = removed !== '' || added !== '';
		const next = parts[index + 1];
		if (part.type === 'removed') {
			removed += part.text;
		} else if (part.type === 'added') {
			added += part.text;
		} else if (inRun && next && next.type !== 'equal' && part.text.trim() === '') {
			removed += part.text;
			added += part.text;
		} else {
			flush();
			pushPart(merged, 'equal', part.text);
		}
	});
	flush();
	return merged;
};

/**
 * Word-level diff of two texts. Parts in order: `equal` text is in both,
 * `removed` only in `before`, `added` only in `after`.
 */
export const diffWords = (before: string, after: string): WordDiffPart[] => {
	const a = tokenizeWords(before);
	const b = tokenizeWords(after);

	let start = 0;
	while (start < a.length && start < b.length && a[start] === b[start]) start++;
	let endA = a.length;
	let endB = b.length;
	while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
		endA--;
		endB--;
	}

	const parts: WordDiffPart[] = [];
	pushPart(parts, 'equal', a.slice(0, start).join(''));
	diffMiddle(a.slice(start, endA), b.slice(start, endB), parts);
	pushPart(parts, 'equal', a.slice(endA).join(''));
	return mergeChangeRuns(parts);
};

/** The parts one side shows: `before` drops added text, `after` drops removed text. */
export const partsForSide = <Part extends { type: string }>(
	parts: Part[],
	side: 'before' | 'after',
): Part[] => parts.filter((part) => part.type !== (side === 'before' ? 'added' : 'removed'));

/** A run of unchanged paragraphs that a condensed diff leaves out. */
export type DiffGap = { type: 'gap' };
/** One whole paragraph that is in both texts, or only in one of them. */
export type ParagraphDiffPart = WordDiffPart | DiffGap;

/** Each non-empty line is one paragraph. Blank lines only separate them. */
export const splitParagraphs = (text: string): string[] =>
	text
		.split('\n')
		.map((line) => line.trimEnd())
		.filter((line) => line.trim() !== '');

/**
 * Paragraph-level diff of two texts, one part per paragraph. A changed
 * paragraph shows as a whole removed paragraph and a whole added one.
 */
export const diffParagraphs = (before: string, after: string): WordDiffPart[] =>
	diffSequences(splitParagraphs(before), splitParagraphs(after));

/**
 * Keeps the changed paragraphs and `context` unchanged paragraphs on each side
 * of a change. One gap stands for each run of paragraphs left out. A diff with
 * no change comes back as it is.
 */
export const condenseParagraphDiff = (parts: WordDiffPart[], context = 1): ParagraphDiffPart[] => {
	if (parts.every((part) => part.type === 'equal')) return parts;
	const nearChange = (index: number) =>
		parts
			.slice(Math.max(index - context, 0), index + context + 1)
			.some((part) => part.type !== 'equal');
	const condensed: ParagraphDiffPart[] = [];
	parts.forEach((part, index) => {
		if (part.type !== 'equal' || nearChange(index)) {
			condensed.push(part);
		} else if (condensed[condensed.length - 1]?.type !== 'gap') {
			condensed.push({ type: 'gap' });
		}
	});
	return condensed;
};

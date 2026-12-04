import { describe, expect, it } from 'vitest';

import {
	condenseParagraphDiff,
	diffParagraphs,
	diffWords,
	partsForSide,
	splitParagraphs,
	tokenizeWords,
} from './twinWordDiff';

const join = (parts: Array<{ text: string }>) => parts.map((part) => part.text).join('');

describe('twinWordDiff', () => {
	it('keeps words and whitespace as tokens', () => {
		expect(tokenizeWords('Hi  there\nfriend')).toEqual(['Hi', '  ', 'there', '\n', 'friend']);
		expect(tokenizeWords('')).toEqual([]);
	});

	it('returns one equal part for identical texts', () => {
		expect(diffWords('Be helpful.', 'Be helpful.')).toEqual([
			{ type: 'equal', text: 'Be helpful.' },
		]);
	});

	it('marks added words', () => {
		expect(diffWords('Be helpful.', 'Be very helpful.')).toEqual([
			{ type: 'equal', text: 'Be ' },
			{ type: 'added', text: 'very ' },
			{ type: 'equal', text: 'helpful.' },
		]);
	});

	it('marks removed and replaced words', () => {
		const parts = diffWords('I cannot help you.', 'I can check that for you.');

		expect(parts).toEqual([
			{ type: 'equal', text: 'I ' },
			{ type: 'removed', text: 'cannot help' },
			{ type: 'added', text: 'can check that for' },
			{ type: 'equal', text: ' you.' },
		]);
	});

	it('handles empty sides', () => {
		expect(diffWords('', 'New text')).toEqual([{ type: 'added', text: 'New text' }]);
		expect(diffWords('Old text', '')).toEqual([{ type: 'removed', text: 'Old text' }]);
		expect(diffWords('', '')).toEqual([]);
	});

	it('rebuilds each side from its parts', () => {
		const before = 'Be helpful.\nAnswer in short sentences.';
		const after = 'Be helpful.\nWhen a lookup fails, offer a next step.\nAnswer in sentences.';
		const parts = diffWords(before, after);

		expect(join(partsForSide(parts, 'before'))).toBe(before);
		expect(join(partsForSide(parts, 'after'))).toBe(after);
	});

	it('falls back to a full replace for very large differences', () => {
		const before = Array.from({ length: 1500 }, (_, i) => `a${i}`).join(' ');
		const after = Array.from({ length: 1500 }, (_, i) => `b${i}`).join(' ');
		const parts = diffWords(before, after);

		expect(parts.map((part) => part.type)).toEqual(['removed', 'added']);
		expect(join(partsForSide(parts, 'after'))).toBe(after);
	});

	describe('paragraph diff', () => {
		const shown = (parts: ReturnType<typeof condenseParagraphDiff>, side: 'before' | 'after') =>
			partsForSide(parts, side).map((part) =>
				'text' in part ? `${part.type}:${part.text}` : 'gap',
			);

		it('splits on lines and skips blank ones', () => {
			expect(splitParagraphs('One.\n\n  \nTwo.  \nThree.')).toEqual(['One.', 'Two.', 'Three.']);
			expect(splitParagraphs('')).toEqual([]);
		});

		it('marks a changed paragraph as one whole removed and one whole added block', () => {
			const before = 'Returns are free.\n\nIf the lookup fails, say sorry.';
			const after = 'Returns are free.\n\nIf the lookup fails, point to support.';

			expect(diffParagraphs(before, after)).toEqual([
				{ type: 'equal', text: 'Returns are free.' },
				{ type: 'removed', text: 'If the lookup fails, say sorry.' },
				{ type: 'added', text: 'If the lookup fails, point to support.' },
			]);
		});

		it('marks added and removed paragraphs', () => {
			expect(diffParagraphs('A.\nB.', 'A.\nNew.\nB.')).toEqual([
				{ type: 'equal', text: 'A.' },
				{ type: 'added', text: 'New.' },
				{ type: 'equal', text: 'B.' },
			]);
			expect(diffParagraphs('A.\nB.', 'A.')).toEqual([
				{ type: 'equal', text: 'A.' },
				{ type: 'removed', text: 'B.' },
			]);
		});

		it('keeps one unchanged paragraph of context and one gap for each run left out', () => {
			const paragraphs = ['P1.', 'P2.', 'P3.', 'P4.', 'P5.', 'P6.', 'P7.'];
			const after = [...paragraphs];
			after[3] = 'P4 changed.';
			const condensed = condenseParagraphDiff(
				diffParagraphs(paragraphs.join('\n'), after.join('\n')),
			);

			expect(shown(condensed, 'before')).toEqual([
				'gap',
				'equal:P3.',
				'removed:P4.',
				'equal:P5.',
				'gap',
			]);
			expect(shown(condensed, 'after')).toEqual([
				'gap',
				'equal:P3.',
				'added:P4 changed.',
				'equal:P5.',
				'gap',
			]);
		});

		it('keeps a single paragraph between two changes', () => {
			const condensed = condenseParagraphDiff(diffParagraphs('A.\nB.\nC.', 'A!\nB.\nC!'));

			expect(condensed.some((part) => part.type === 'gap')).toBe(false);
			expect(shown(condensed, 'after')).toEqual(['added:A!', 'equal:B.', 'added:C!']);
		});

		it('returns a diff without changes as it is', () => {
			const parts = diffParagraphs('Same.\nText.', 'Same.\nText.');
			expect(condenseParagraphDiff(parts)).toEqual(parts);
		});
	});
});

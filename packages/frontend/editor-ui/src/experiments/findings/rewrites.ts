import type { ReasonChip } from './verdictPanel.types';

/**
 * AI Trust prototype: the chips under a rejected output, and the deterministic
 * rewrites some of them carry.
 *
 * Chips do two different jobs, and the difference is deliberate. Where a chip
 * names something a rule can genuinely do ("Shorten"), tapping it rewrites the
 * output and hands the result back editable — the user steers instead of
 * explaining. Where a chip names a judgement no rule can carry out ("Amount
 * wrong"), it records the reason and nothing more. Faking a rewrite there would
 * be inventing an opinion and attributing it to the system.
 */

const DECIMAL_SENTINEL = '\u0000';

function guardDecimals(text: string): string {
	// A decimal point is not a sentence end — splitting on it turns €1,240.50
	// into two sentences and mangles the number.
	return text.replace(/(\d)\.(\d)/g, `$1${DECIMAL_SENTINEL}$2`);
}

function restoreDecimals(text: string): string {
	return text.replaceAll(DECIMAL_SENTINEL, '.');
}

function sentencesOf(text: string): string[] {
	return (text.match(/[^.!?\n]+[.!?]?/g) ?? []).map((sentence) => sentence.trim()).filter(Boolean);
}

/** Two sentences is the shortest that still carries a fact plus its ask. */
export function keepFirstSentences(text: string): string {
	const guarded = guardDecimals(text);
	const kept = sentencesOf(guarded).slice(0, 2);
	return restoreDecimals(kept.length > 0 ? kept.join(' ') : guarded);
}

/** Greetings and sign-offs are the preamble people mean. */
export function dropGreeting(text: string): string {
	const kept = text
		.split('\n')
		.filter(
			(line) =>
				!/^\s*(hi|hello|hey|dear|good (morning|afternoon))\b/i.test(line) &&
				!/^\s*(best|thanks|regards|cheers)\b/i.test(line),
		);
	return (
		kept
			.join('\n')
			.replace(/\n{3,}/g, '\n\n')
			.trim() || text
	);
}

/**
 * Slack shortcodes and unicode emoji both count. A sentence built around a
 * shortcode ("React with :white_check_mark: once reviewed") goes entirely —
 * excising just the token leaves "React with once reviewed", which reads worse
 * than the emoji did.
 */
export function stripEmoji(text: string): string {
	const guarded = guardDecimals(text);
	const kept = sentencesOf(guarded).filter((sentence) => !/:[a-z0-9_+-]+:/i.test(sentence));
	const base = kept.length > 0 ? kept.join(' ') : guarded;
	return restoreDecimals(base)
		.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
		.replace(/[ \t]{2,}/g, ' ')
		.replace(/\s+([.,!?])/g, '$1')
		.trim();
}

const URGENCY_WORDS = /\b(ASAP|URGENT(LY)?|IMMEDIATELY|NOW|TODAY)\b/g;

/**
 * Tone is mostly punctuation and volume: exclamation marks, chummy greetings and
 * shouted urgency. Each is a mechanical change, so the result is still the
 * user's message — only quieter.
 */
export function softenTone(text: string): string {
	return text
		.replace(/!+/g, '.')
		.replace(/\b(hey|hi) there\b/gi, 'Hello')
		.replace(/^(\s*)(hey|hi)\b/gim, '$1Hello')
		.replace(URGENCY_WORDS, '')
		.replace(/[ \t]{2,}/g, ' ')
		.replace(/\s+([.,!?])/g, '$1')
		.replace(/\.{2,}/g, '.')
		.trim();
}

export const DEFAULT_REASON_CHIPS: ReasonChip[] = [
	{ label: 'Amount wrong' },
	{ label: 'Date wrong' },
	{ label: 'Company wrong' },
	{ label: 'Shorten', rewrite: keepFirstSentences },
	{ label: 'Lose the emoji', rewrite: stripEmoji },
	{ label: 'Change tone', rewrite: softenTone },
];

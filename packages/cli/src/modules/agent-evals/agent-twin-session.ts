import { isLlmMessage, type AgentMessage, type Message } from '@n8n/agents';
import type { TwinReplayToolCall } from '@n8n/api-types';

export interface SessionTurnSplit {
	/** Everything the model saw before the replayed turn. */
	history: AgentMessage[];
	/** The user's text at the replayed turn. */
	input: string;
	/** What the agent replied at this turn in the real session. */
	recordedText: string;
	recordedToolCalls: TwinReplayToolCall[];
	turnCount: number;
}

/** A message the user wrote. Tool-sourced user messages carry an `origin`. */
function isUserTurn(message: AgentMessage): message is Message {
	return isLlmMessage(message) && message.role === 'user' && message.origin === undefined;
}

function textOf(message: Message): string {
	return message.content
		.flatMap((part) => (part.type === 'text' ? [part.text] : []))
		.join('\n')
		.trim();
}

/**
 * Splits a stored session at user turn `turn` (zero-based). Returns undefined
 * when the session has no such turn or the turn has no text to send again.
 */
export function splitSessionAtTurn(
	messages: AgentMessage[],
	turn: number,
): SessionTurnSplit | undefined {
	const turnStarts = messages.flatMap((message, index) => (isUserTurn(message) ? [index] : []));
	const start = turnStarts[turn];
	if (start === undefined) return undefined;

	const userMessage = messages[start];
	if (!isUserTurn(userMessage)) return undefined;
	const input = textOf(userMessage);
	if (input.length === 0) return undefined;

	const end = turnStarts[turn + 1] ?? messages.length;
	const recordedTexts: string[] = [];
	const recordedToolCalls: TwinReplayToolCall[] = [];
	for (const message of messages.slice(start + 1, end)) {
		if (!isLlmMessage(message) || message.role !== 'assistant') continue;
		const text = textOf(message);
		if (text.length > 0) recordedTexts.push(text);
		for (const part of message.content) {
			// Provider-run steps (such as a model's own tool search) are not the agent's tools.
			if (part.type !== 'tool-call' || part.providerExecuted) continue;
			recordedToolCalls.push({
				tool: part.toolName,
				input: part.input,
				...(part.state === 'resolved' ? { output: part.output } : {}),
				...(part.state === 'rejected' ? { error: part.error } : {}),
			});
		}
	}

	return {
		history: messages.slice(0, start),
		input,
		// The final reply is what the user saw; earlier texts were in-between steps.
		recordedText: recordedTexts.at(-1) ?? '',
		recordedToolCalls,
		turnCount: turnStarts.length,
	};
}

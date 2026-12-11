import { isRecord } from '@n8n/utils/is-record';

import type { AgentHeldAction } from '@/features/agents/components/chatMode/heldActions';
import type { ToolCall } from '@/features/ai/shared/agentsChat/types';

/**
 * Local design exploration (`st_held=card`): the card is a port of the test copy
 * prototype. It reads the merged held actions in the shape the prototype used.
 */
export interface HeldCardChange {
	id: string;
	kind: 'email' | 'message' | 'record' | 'other';
	app: string;
	/** Node type of the app, for its icon. */
	nodeType?: string;
	action: AgentHeldAction;
	title: string;
	email?: { to: string[]; cc?: string[]; subject: string; body: string };
	message?: { channel: string; text: string; inThread: boolean };
	record?: {
		label: string;
		object: string;
		fields: Array<{ name: string; before?: string | null; after: string | null }>;
	};
	other?: { method: string; url: string; body?: unknown };
	/** Set once the action ran in the real app. */
	appliedAt?: string;
}

function text(value: unknown): string {
	if (typeof value === 'string') return value;
	if (value === undefined || value === null) return '';
	return JSON.stringify(value);
}

function list(value: unknown): string[] {
	if (Array.isArray(value)) return value.map(text).filter(Boolean);
	return text(value)
		.split(',')
		.map((part) => part.trim())
		.filter(Boolean);
}

const RECORD_SKIP_KEYS = new Set(['issueId', 'id', 'identifier']);

export function toHeldCardChange(action: AgentHeldAction): HeldCardChange {
	const input = isRecord(action.input) ? action.input : {};
	const base = {
		id: action.actionId,
		app: action.appName,
		nodeType: action.nodeType,
		action,
		title: `${action.appName}: ${action.actionLabel}`,
	};
	const tool = action.toolName.toLowerCase();
	if (action.icon === 'mail' || tool.includes('gmail') || tool.includes('email')) {
		return {
			...base,
			kind: 'email',
			email: {
				to: list(input.to ?? input.sendTo ?? input.recipient ?? input.email),
				cc: input.cc === undefined ? undefined : list(input.cc),
				subject: text(input.subject),
				body: text(input.body ?? input.message ?? input.text),
			},
		};
	}
	if (action.icon === 'message-square') {
		return {
			...base,
			kind: 'message',
			message: {
				channel: text(input.channel ?? input.channelName ?? action.target),
				text: text(input.text ?? input.message),
				inThread: Boolean(input.thread_ts ?? input.threadTs),
			},
		};
	}
	if (Object.keys(input).length > 0 && !input.url) {
		const label = text(input.issueId ?? input.identifier ?? input.id ?? action.target);
		return {
			...base,
			kind: 'record',
			record: {
				label,
				// "Update linear issue" → "issue": drop the verb and the app name.
				object:
					action.actionLabel
						.split(' ')
						.slice(1)
						.filter((word) => word.toLowerCase() !== action.appName.toLowerCase())
						.join(' ') || 'record',
				fields: Object.entries(input)
					.filter(([key]) => !RECORD_SKIP_KEYS.has(key))
					.map(([key, value]) => ({
						name: key.charAt(0).toUpperCase() + key.slice(1),
						after: text(value),
					})),
			},
		};
	}
	return {
		...base,
		kind: 'other',
		other: { method: text(input.method) || 'POST', url: text(input.url), body: input.body },
	};
}

export function getInitials(name: string): string {
	const parts = name.trim().split(/\s+/).filter(Boolean);
	const letters = parts.length > 1 ? [parts[0], parts[parts.length - 1]] : parts;
	return letters
		.map((part) => part.charAt(0).toUpperCase())
		.join('')
		.slice(0, 2);
}

export function formatHeldCardTime(time: string | number): string {
	const date = new Date(time);
	if (Number.isNaN(date.getTime())) return '';
	return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/** Splits `**bold**` runs out of a message, so the text shows without the markers. */
export function splitBoldText(value: string): Array<{ text: string; bold: boolean }> {
	return value
		.split(/(\*\*[^*\n]+\*\*)/)
		.filter((part) => part.length > 0)
		.map((part) =>
			part.startsWith('**') && part.endsWith('**') && part.length > 4
				? { text: part.slice(2, -2), bold: true }
				: { text: part, bold: false },
		);
}

/** Ids of reply rows start with this. The server has no held action for them. */
export const REPLY_ACTION_PREFIX = 'reply:';

export function isReplyActionId(actionId: string): boolean {
	return actionId.startsWith(REPLY_ACTION_PREFIX);
}

const EMAIL_ADDRESS = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

/**
 * Local design exploration: the person an email reply goes to. The agent read the
 * customer's email in this turn, so it is the first address in what a mail tool
 * returned, other than the support inbox.
 */
export function replyRecipientOf(toolCalls: readonly ToolCall[]): string | undefined {
	for (const toolCall of toolCalls) {
		if (!/mail/i.test(toolCall.tool) || toolCall.output === undefined) continue;
		const addresses = JSON.stringify(toolCall.output).match(EMAIL_ADDRESS) ?? [];
		const customer = addresses.find((address) => !/support|noreply|no-reply/i.test(address));
		if (customer) return customer;
	}
	return undefined;
}

/**
 * Local design exploration: the agent's reply as a held action, so Run, the
 * confirm dialog and the done note count it with the other rows.
 */
export function replyHeldAction(options: {
	replyId: string;
	source: 'email' | 'slack';
	text: string;
	recipient?: string;
	channel?: string;
}): AgentHeldAction {
	const isEmail = options.source === 'email';
	return {
		actionId: `${REPLY_ACTION_PREFIX}${options.replyId}`,
		toolName: isEmail ? 'Reply by email' : 'Reply in thread',
		appName: isEmail ? 'Gmail' : 'Slack',
		actionLabel: isEmail ? 'Reply' : 'Reply in thread',
		target: isEmail ? options.recipient : options.channel,
		input: isEmail
			? { to: options.recipient, message: options.text }
			: { channel: options.channel, text: options.text, thread_ts: 'thread' },
		icon: isEmail ? 'mail' : 'message-square',
		nodeType: isEmail ? 'n8n-nodes-base.gmail' : 'n8n-nodes-base.slack',
	};
}

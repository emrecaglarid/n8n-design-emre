import { parseTestChannelMessage } from '@n8n/api-types';
import { computed, watch, type Ref } from 'vue';

import { CHAT_MESSAGE_ROLE } from '@/features/ai/shared/agentsChat/constants';
import {
	DISPLAY_GROUP_KIND,
	type DisplayGroup,
} from '@/features/ai/shared/agentsChat/displayGroups';

import {
	getChannelMessages,
	getTurnChanges,
	type TestChannelSend,
	type TestCopyTurnItem,
	type TestCopyTurns,
} from './testCopy.utils';
import { useTestCopyChat } from './useTestCopyChat';

/** Channel tiles for user messages and the changes row of each turn that made changes. */
export function useTestCopyMessageList(
	displayGroups: Ref<DisplayGroup[]>,
	/** The agent finished its turn: nothing streams and nothing is being sent. */
	_isIdle: () => boolean = () => true,
) {
	const { store, isActive } = useTestCopyChat();

	const channelSendByGroupId = computed<Map<string, TestChannelSend>>(() => {
		if (!store || !isActive.value) return new Map();
		const userMessages = displayGroups.value.flatMap((group) =>
			group.kind === DISPLAY_GROUP_KIND.MESSAGE && group.message.role === CHAT_MESSAGE_ROLE.USER
				? [{ id: group.id, text: group.message.content }]
				: [],
		);
		return getChannelMessages(userMessages, store.sessionChannelSends);
	});

	const turns = computed<TestCopyTurns>(() => {
		if (!store || !isActive.value || store.changes.length === 0) {
			return { changes: new Map(), replies: new Map() };
		}
		const items: TestCopyTurnItem[] = [];
		for (const group of displayGroups.value) {
			if (group.kind === DISPLAY_GROUP_KIND.BACKGROUND_JOB_SIGNAL) continue;
			if (group.kind === DISPLAY_GROUP_KIND.TOOL_RUN) {
				items.push({
					id: group.id,
					role: 'assistant',
					toolCallIds: group.toolCalls.map((tc) => tc.toolCallId),
					hasText: Boolean(group.finalMessage?.content),
				});
				continue;
			}
			const isUser = group.message.role === CHAT_MESSAGE_ROLE.USER;
			items.push({
				id: group.id,
				role: isUser ? 'user' : 'assistant',
				toolCallIds: (group.message.toolCalls ?? []).map((tc) => tc.toolCallId),
				createdAt: group.message.createdAt,
				hasText: !isUser && Boolean(group.message.content),
			});
		}
		return getTurnChanges(items, store.changes, new Set(channelSendByGroupId.value.keys()));
	});

	// Replies are kept apart from the changes: a Slack session shows them as the agent's messages.
	const turnChangesByGroupId = computed(() => turns.value.changes);

	/** The place of the first user message. A session started from Slack is drawn as its thread. */
	const firstPlace = computed<TestChannelSend | null | undefined>(() => {
		if (!store || !isActive.value) return undefined;
		const first = displayGroups.value.find(
			(group) =>
				group.kind === DISPLAY_GROUP_KIND.MESSAGE && group.message.role === CHAT_MESSAGE_ROLE.USER,
		);
		if (!first) return undefined;
		return channelSendByGroupId.value.get(first.id) ?? null;
	});

	/** The first user message as the builder wrote it, for "Open in n8n Chat". */
	const firstMessageText = computed(() => {
		const first = displayGroups.value.find(
			(group) =>
				group.kind === DISPLAY_GROUP_KIND.MESSAGE && group.message.role === CHAT_MESSAGE_ROLE.USER,
		);
		if (!first || first.kind !== DISPLAY_GROUP_KIND.MESSAGE) return '';
		return (
			channelSendByGroupId.value.get(first.id)?.text ??
			parseTestChannelMessage(first.message.content)?.text ??
			first.message.content
		);
	});
	watch(firstMessageText, (text) => store?.setFirstMessageText(text), { immediate: true });

	// The history is the source of truth for the place, also after a reload.
	watch(
		firstPlace,
		(place) => {
			if (place !== undefined) store?.setSessionPlace(place);
		},
		{ immediate: true },
	);

	const thread = computed(() => store?.threadPlace ?? null);

	/** A test chat with messages: it gets the test header at the top. */
	const isTestChat = computed(
		() => Boolean(store) && isActive.value && displayGroups.value.length > 0,
	);

	return { channelSendByGroupId, turnChangesByGroupId, thread, isTestChat };
}

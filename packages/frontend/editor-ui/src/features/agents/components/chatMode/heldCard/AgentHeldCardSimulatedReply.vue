<script setup lang="ts">
import { N8nIcon } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';
import { computed } from 'vue';

import type { AgentTestRunCommitResponse } from '@/features/agents/composables/useAgentApi';
import type { AgentJsonConfig } from '@/features/agents/types';

import AgentMarkdownChunk from '@/features/agents/components/AgentMarkdownChunk.vue';
import AgentPersonalisationIcon from '@/features/agents/components/AgentPersonalisationIcon.vue';
import AgentHeldActionIcon from '@/features/agents/components/chatMode/AgentHeldActionIcon.vue';
import type { AgentHeldAction } from '@/features/agents/components/chatMode/heldActions';
import AgentHeldCardTurnChanges from './AgentHeldCardTurnChanges.vue';
import { replyHeldAction, toHeldCardChange } from './heldCardChanges';

/**
 * Local design exploration (`st_held=card`), ported from the test copy prototype.
 * The agent's reply in a test, with the actions it held: one dashed card holds
 * them as one list, the message first, then each held action. The tool calls
 * that ran stay above, outside it.
 */
const props = withDefaults(
	defineProps<{
		actions: AgentHeldAction[];
		/** The reply text. Without it the list has no message row. */
		replyText?: string;
		/** The person the reply goes to, for example "Maja". */
		replyTo?: string;
		/** The channel of a Slack session, for example "#support". The reply is a post there. */
		slackChannel?: string;
		/** The channel the reply goes back to. Only such a reply is a row of the card. */
		replySource?: 'email' | 'slack';
		/** The id of the reply's turn. The reply row's held action uses it. */
		replyId?: string;
		/** Where an email reply goes, for example "maya.chen@acme.io". */
		replyRecipient?: string;
		/** The Slack channel of the thread a reply goes to, for example "#support". */
		replyChannel?: string;
		agentConfig?: AgentJsonConfig | null;
		committed?: AgentTestRunCommitResponse;
		busy?: boolean;
		runDisabled?: boolean;
	}>(),
	{
		replyText: '',
		replyTo: undefined,
		slackChannel: undefined,
		replySource: undefined,
		replyId: undefined,
		replyRecipient: undefined,
		replyChannel: undefined,
		agentConfig: null,
		committed: undefined,
		busy: false,
		runDisabled: false,
	},
);

const emit = defineEmits<{ 'run-actions': [actions: AgentHeldAction[]] }>();

const i18n = useI18n();

function normalizeToolName(name: string): string {
	return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** "n8n-nodes-base.gmail" → "Gmail". */
function appNameOf(nodeType: string): string {
	const short = nodeType.split('.').pop() ?? nodeType;
	return short.charAt(0).toUpperCase() + short.slice(1);
}

/**
 * A tool such as "Send email" does not name its app, so its icon fell back to a
 * generic one. The agent's own tool config knows the node type: use its logo.
 */
const actionsWithApps = computed<AgentHeldAction[]>(() => {
	const nodeTypes = new Map<string, string>();
	for (const tool of props.agentConfig?.tools ?? []) {
		if (tool.type === 'node') nodeTypes.set(normalizeToolName(tool.name), tool.node.nodeType);
	}
	return props.actions.map((action) => {
		if (action.nodeType) return action;
		const nodeType = nodeTypes.get(normalizeToolName(action.toolName));
		return nodeType ? { ...action, nodeType, appName: appNameOf(nodeType) } : action;
	});
});

const messageLabel = computed(() => {
	if (!props.replyText.trim()) return undefined;
	if (props.slackChannel) {
		return i18n.baseText('agents.testRun.explore.card.postIn', {
			interpolate: { channel: props.slackChannel },
		});
	}
	if (props.replySource === 'slack') {
		return i18n.baseText('agents.testRun.explore.card.action.reply');
	}
	return props.replyTo
		? i18n.baseText('agents.testRun.explore.card.replyTo', { interpolate: { name: props.replyTo } })
		: i18n.baseText('agents.testRun.explore.card.reply');
});

/** The reply row is a held action too: Run sends it with the others. */
const replyAction = computed<AgentHeldAction | undefined>(() =>
	messageLabel.value && props.replySource && props.replyId
		? replyHeldAction({
				replyId: props.replyId,
				source: props.replySource,
				text: props.replyText,
				recipient: props.replyRecipient,
				channel: props.replyChannel,
			})
		: undefined,
);

/** Where the reply goes, as the reply row's detail line. */
const replyDetail = computed(() => {
	if (props.replySource === 'email') {
		return props.replyRecipient
			? i18n.baseText('agents.testRun.explore.card.emailTo', {
					interpolate: { to: props.replyRecipient },
				})
			: undefined;
	}
	if (props.replySource === 'slack' && props.replyChannel) {
		return i18n.baseText('agents.testRun.explore.card.threadIn', {
			interpolate: { channel: props.replyChannel },
		});
	}
	return undefined;
});

const REPLY_ICONS = {
	email: { icon: 'mail', nodeType: 'n8n-nodes-base.gmail' },
	slack: { icon: 'message-square', nodeType: 'n8n-nodes-base.slack' },
} as const;

/** A held post with the reply's own text is the reply row, not a second row. */
function isReplyPost(action: AgentHeldAction): boolean {
	const change = toHeldCardChange(action);
	const text = props.replyText.trim();
	return Boolean(text) && change.kind === 'message' && change.message?.text.trim() === text;
}

/** "3 actions on hold": always the number of rows in the card, the reply row included. */
const headerLabel = computed(() => {
	const actionRows = messageLabel.value
		? props.actions.filter((action) => !isReplyPost(action)).length
		: props.actions.length;
	const count = actionRows + (messageLabel.value ? 1 : 0);
	return count > 0
		? i18n.baseText('agents.testRun.explore.card.heldCount', {
				adjustToNumber: count,
				interpolate: { count: String(count) },
			})
		: i18n.baseText('agents.testRun.explore.card.heldLabel');
});
</script>

<template>
	<div :class="$style.frame" data-testid="agent-held-actions-card">
		<!-- The dashes are drawn in SVG: a CSS dashed border cannot set the dash length. -->
		<svg :class="$style.dashes" aria-hidden="true">
			<rect :class="$style.dashRect" x="0.5" y="0.5" />
		</svg>
		<!-- The card's header; in a Slack session it stays in view while a long post scrolls. -->
		<span
			:class="[$style.label, { [$style.sticky]: slackChannel }]"
			data-testid="agent-held-card-label"
		>
			<N8nIcon icon="pause" :size="14" />
			{{ headerLabel }}
		</span>
		<AgentHeldCardTurnChanges
			:actions="actionsWithApps"
			:message-label="messageLabel"
			:message-detail="replyDetail"
			:reply-action="replyAction"
			:message-text="replyText"
			:message-is-post="Boolean(slackChannel)"
			:agent-name="agentConfig?.name"
			:committed="committed"
			:busy="busy"
			:run-disabled="runDisabled"
			@run-actions="emit('run-actions', $event)"
		>
			<template #messageIcon>
				<AgentHeldActionIcon v-if="replySource" :action="REPLY_ICONS[replySource]" :size="16" />
				<AgentHeldActionIcon
					v-else-if="slackChannel"
					:action="{ icon: 'message-square', nodeType: 'n8n-nodes-base.slack' }"
					:size="16"
				/>
				<AgentPersonalisationIcon
					v-else
					:personalisation="agentConfig?.personalisation"
					:size="16"
				/>
			</template>
			<template #message><AgentMarkdownChunk :source="replyText" /></template>
		</AgentHeldCardTurnChanges>
	</div>
</template>

<style lang="scss" module>
/* One white card, also on the tinted background of a Slack session. */
.frame {
	/* Header and footer bands run to the inside of the dashed border, on a grey one step darker than the card. */
	--test-copy--card-inset: calc(var(--spacing--md) - 1px);
	--test-copy--card-band: var(--background--subtle);
	--test-copy--card-band-radius: calc(var(--radius--lg) - 1px);
	--test-copy--footer-line: none;
	/* Full-width row bands meet the header and footer bands with no gap. */
	--test-copy--footer-gap: 0;

	position: relative;
	display: flex;
	flex-direction: column;
	margin-block: var(--spacing--sm);
	padding: var(--spacing--sm) var(--spacing--md) var(--spacing--md);
	border-radius: var(--radius--lg);
	background-color: var(--background--surface);
}

.dashes {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	overflow: visible;
	pointer-events: none;
}

.dashRect {
	width: calc(100% - 1px);
	height: calc(100% - 1px);
	rx: var(--radius--lg);
	fill: none;
	stroke: var(--border-color--strong);
	stroke-width: 1px;
	stroke-dasharray: 6 4;
}

/* The header band: grey, from the card's top edge, apart from the rows. */
.label {
	display: flex;
	align-items: center;
	gap: var(--spacing--3xs);
	margin: calc(var(--spacing--sm) * -1 + 1px) calc(var(--test-copy--card-inset) * -1) 0;
	padding: calc(var(--spacing--sm) - 1px) var(--test-copy--card-inset) var(--spacing--sm);
	border-radius: var(--test-copy--card-band-radius) var(--test-copy--card-band-radius) 0 0;
	background-color: var(--test-copy--card-band);
	color: var(--text-color);
	font-size: var(--font-size--sm);
	font-weight: var(--font-weight--medium);
	line-height: var(--line-height--md);
}

/* Sticks under the thread's header (its height comes from the thread note). */
.sticky {
	position: sticky;
	top: var(--test-copy--note-height, 0);
	z-index: 1;
}
</style>

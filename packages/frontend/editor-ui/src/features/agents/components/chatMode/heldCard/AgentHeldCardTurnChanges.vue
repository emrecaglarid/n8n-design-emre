<script setup lang="ts">
import { N8nButton, N8nTooltip } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';
import { computed, ref, watch } from 'vue';

import type { AgentTestRunCommitResponse } from '@/features/agents/composables/useAgentApi';

import AgentHeldActionIcon from '@/features/agents/components/chatMode/AgentHeldActionIcon.vue';
import {
	formatCommitTime,
	type AgentHeldAction,
} from '@/features/agents/components/chatMode/heldActions';
import AgentHeldCardChangePreview from './AgentHeldCardChangePreview.vue';
import AgentHeldCardHeldRow from './AgentHeldCardHeldRow.vue';
import { toHeldCardChange, type HeldCardChange } from './heldCardChanges';

/**
 * The held list of one assistant turn: one accordion of rows. With a message
 * label, the agent's message is the first row and starts open. Then one row
 * per held action, opening on what it does, and the run button at the end.
 * One row is open at a time. Ported from the test copy prototype.
 */
const props = defineProps<{
	actions: AgentHeldAction[];
	/** The first row, for example "Reply to Maja". Its content is the message slot. */
	messageLabel?: string;
	/** The message text: a held post with the same text is the message, not a second row. */
	messageText?: string;
	/** The message is itself a post (a Slack session), so another post is an extra one. */
	messageIsPost?: boolean;
	/** The message row's detail line, for example "To maya@acme.io". */
	messageDetail?: string;
	/** The message row as a held action: Run sends it first, with the other rows. */
	replyAction?: AgentHeldAction;
	agentName?: string;
	committed?: AgentTestRunCommitResponse;
	busy?: boolean;
	runDisabled?: boolean;
}>();

const emit = defineEmits<{ 'run-actions': [actions: AgentHeldAction[]] }>();

const MESSAGE_ROW = 'message';
const openRow = ref<string | null>(props.messageLabel ? MESSAGE_ROW : null);

const touched = ref(false);

function toggle(row: string) {
	touched.value = true;
	openRow.value = openRow.value === row ? null : row;
}

// The reply streams in after the card mounts: open it when it arrives, as the prototype did.
watch(
	() => props.messageLabel,
	(label) => {
		if (label && !touched.value && openRow.value === null) openRow.value = MESSAGE_ROW;
	},
);

const i18n = useI18n();

function resultOf(id: string) {
	return props.committed?.results.find((result) => result.actionId === id);
}

/** The held actions in the prototype's shape, with the outcome of a run if there was one. */
const changes = computed<HeldCardChange[]>(() =>
	props.actions.map((action) => {
		const change = toHeldCardChange(action);
		const result = resultOf(action.actionId);
		return result && result.status !== 'failed'
			? { ...change, appliedAt: props.committed?.committedAt }
			: change;
	}),
);

const attempted = computed(() => Boolean(props.committed));
const canApply = computed(() => total.value > 0 && !attempted.value);

const note = computed(() => {
	if (doneCount.value === total.value) {
		return i18n.baseText('agents.testRun.explore.card.doneNote', {
			interpolate: { time: props.committed ? formatCommitTime(props.committed.committedAt) : '' },
		});
	}
	return i18n.baseText('agents.testRun.explore.card.partlyNote', {
		interpolate: { done: String(doneCount.value), count: String(total.value) },
	});
});

const runLabel = computed(() =>
	i18n.baseText('agents.testRun.explore.card.run', {
		adjustToNumber: total.value,
		interpolate: { count: String(total.value) },
	}),
);

/** The merged confirm dialog runs the actions, one at a time, in agent order. */
function onRun() {
	if (props.busy || props.runDisabled || !canApply.value) return;
	emit('run-actions', rowActions.value);
}

function channelLabel(channel: string): string {
	return channel.startsWith('#') || channel.length === 0 ? channel : `#${channel}`;
}

function hostOf(url: string): string {
	try {
		return new URL(url).host;
	} catch {
		return url;
	}
}

/** What happens, in a few words, for example "Send email". As in the confirm dialog. */
function actionTitle(change: HeldCardChange): string {
	switch (change.kind) {
		case 'email':
			return i18n.baseText('agents.testRun.explore.card.action.email');
		case 'message':
			return i18n.baseText(
				change.message?.inThread
					? 'agents.testRun.explore.card.action.reply'
					: 'agents.testRun.explore.card.action.message',
			);
		case 'record':
			return change.record
				? i18n.baseText('agents.testRun.explore.card.action.record', {
						interpolate: { object: change.record.object.toLowerCase() },
					})
				: i18n.baseText('agents.testRun.explore.card.action.other');
		default:
			return i18n.baseText('agents.testRun.explore.card.action.other');
	}
}

/** The target and detail, for example "jane@example.com, Your refund". */
function actionDetail(change: HeldCardChange): string {
	if (change.kind === 'email' && change.email) {
		return [change.email.to.join(', '), change.email.subject].filter(Boolean).join(', ');
	}
	if (change.kind === 'message' && change.message) return channelLabel(change.message.channel);
	if (change.kind === 'record' && change.record) return change.record.label;
	if (change.other?.url) return hostOf(change.other.url);
	return change.app;
}

/** Where the reply goes; without a channel, the reply's first line. */
const messageRowDetail = computed(
	() =>
		props.messageDetail ??
		props.messageText
			?.trim()
			.split('\n')[0]
			?.replace(/[*_#>`]/g, '') ??
		'',
);

function isMessagePost(change: HeldCardChange): boolean {
	const text = props.messageText?.trim();
	return Boolean(text) && change.kind === 'message' && change.message?.text.trim() === text;
}

/** Actions in the order the agent made them, without a post that is the message itself. */
const ordered = computed(() => changes.value.filter((change) => !isMessagePost(change)));

/** Every row the card runs, in order: the reply first, then the actions. */
const rowActions = computed<AgentHeldAction[]>(() => [
	...(props.replyAction ? [props.replyAction] : []),
	...ordered.value.map((change) => change.action),
]);

function ran(id: string): boolean {
	const result = resultOf(id);
	return Boolean(result) && result?.status !== 'failed';
}

const total = computed(() => rowActions.value.length);
const doneCount = computed(() => rowActions.value.filter((action) => ran(action.actionId)).length);

function applyErrorOf(id: string): string | undefined {
	const result = resultOf(id);
	return result?.status === 'failed' ? (result.error ?? '') : undefined;
}

const changeIds = computed(() => changes.value.map((change) => change.id).join(' '));
</script>

<template>
	<div
		:class="$style.turnChanges"
		:data-test-copy-change-ids="changeIds"
		data-testid="agent-held-card-turn-changes"
	>
		<div :class="$style.list">
			<AgentHeldCardHeldRow
				v-if="messageLabel"
				:label="messageLabel"
				:detail="messageRowDetail"
				:sent="replyAction ? ran(replyAction.actionId) : false"
				:open="openRow === MESSAGE_ROW"
				data-test-copy-message-row
				@toggle="toggle(MESSAGE_ROW)"
			>
				<template #icon><slot name="messageIcon" /></template>
				<slot name="message" />
			</AgentHeldCardHeldRow>
			<AgentHeldCardHeldRow
				v-for="change in ordered"
				:key="change.id"
				:label="actionTitle(change)"
				:detail="actionDetail(change)"
				:sent="ran(change.id)"
				:open="openRow === change.id"
				:data-test-copy-change-id="change.id"
				@toggle="toggle(change.id)"
			>
				<template #icon><AgentHeldActionIcon :action="change.action" :size="16" /></template>
				<div :class="$style.preview">
					<AgentHeldCardChangePreview
						:change="change"
						:agent-name="agentName"
						:apply-error="applyErrorOf(change.id)"
						hide-source-icon
					/>
				</div>
			</AgentHeldCardHeldRow>
		</div>
		<!-- The footer band: a hairline sets it apart from the rows. -->
		<div v-if="canApply || attempted" :class="$style.footer" data-testid="agent-held-card-footer">
			<div v-if="canApply" :class="$style.actions">
				<N8nTooltip
					:content="i18n.baseText('agents.testRun.explore.card.runTooltip')"
					placement="bottom"
				>
					<N8nButton
						variant="outline"
						size="small"
						icon="play"
						:label="runLabel"
						:loading="busy"
						:disabled="runDisabled"
						data-testid="agent-held-actions-run-btn"
						data-attr="agent-held-card-run"
						@click="onRun"
					/>
				</N8nTooltip>
			</div>
			<p v-else :class="$style.noteText" data-testid="agent-held-card-note">
				{{ note }}
			</p>
		</div>
	</div>
</template>

<style lang="scss" module>
.turnChanges {
	display: flex;
	flex-direction: column;
	align-items: stretch;
	min-width: 0;
}

/* In the card, the rows run edge to edge between the dashed borders, like the header and footer bands. */
.list {
	display: flex;
	flex-direction: column;
	min-width: 0;
	margin-inline: calc(var(--test-copy--card-inset, 0px) * -1);
}

/* The row already frames the preview: no second box inside the card. */
.preview {
	max-width: min(calc(var(--spacing--5xl) * 2), 100%);

	:global([data-test-copy-preview]) {
		padding: 0;
		border: none;
		background: none;
	}
}

.noteText {
	min-width: 0;
	margin: 0;
	color: var(--text-color--subtle);
	font-size: var(--font-size--sm);
	line-height: var(--line-height--md);
	overflow-wrap: anywhere;
}

/*
 * The footer band. In the card it is grey and runs to the inside of the
 * border, down to the bottom edge; on its own it gets a hairline above it.
 * The Run button sits at its left.
 */
.footer {
	display: flex;
	margin: var(--test-copy--footer-gap, var(--spacing--2xs))
		calc(var(--test-copy--card-inset, 0px) * -1) calc(var(--test-copy--card-inset, 0px) * -1);
	padding: var(--spacing--sm) var(--test-copy--card-inset, 0);
	border-top: var(
		--test-copy--footer-line,
		var(--border-width) solid var(--border-color--light, var(--border-color))
	);
	border-radius: 0 0 var(--test-copy--card-band-radius, 0) var(--test-copy--card-band-radius, 0);
	background-color: var(--test-copy--card-band, transparent);
}

.actions {
	display: flex;
}
</style>

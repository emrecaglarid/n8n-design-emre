<script setup lang="ts">
import type { AgentTestChange } from '@n8n/api-types';
import { N8nButton, N8nTooltip } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';
import { computed, ref } from 'vue';

import { useOptionalAgentTestCopyStore } from '../testCopy.store';
import { sortChangesNewestFirst } from '../testCopy.utils';
import { useHeldActionNames } from '../useHeldActionNames';
import { useTurnHeldActions } from '../useTurnHeldActions';
import AgentTestCopyAppIcon from './AgentTestCopyAppIcon.vue';
import AgentTestCopyApplyModal from './AgentTestCopyApplyModal.vue';
import AgentTestCopyChangePreview from './AgentTestCopyChangePreview.vue';
import AgentTestCopyHeldRow from './AgentTestCopyHeldRow.vue';

/**
 * The held list of one assistant turn: one accordion of rows. With a message
 * label, the agent's message is the first row and starts open. Then one row
 * per held action, opening on what it would do, and the run button at the end.
 * One row is open at a time.
 */
const props = defineProps<{
	changes: AgentTestChange[];
	/** The first row, for example "Would reply to Maja". Its content is the message slot. */
	messageLabel?: string;
	/** The message text: a held post with the same text is the message, not a second row. */
	messageText?: string;
	/** The message is itself a post (a Slack session), so another post is an extra one. */
	messageIsPost?: boolean;
}>();

const MESSAGE_ROW = 'message';
const openRow = ref<string | null>(props.messageLabel ? MESSAGE_ROW : null);

function toggle(row: string) {
	openRow.value = openRow.value === row ? null : row;
}

const i18n = useI18n();
const store = useOptionalAgentTestCopyStore();
const held = useTurnHeldActions(() => props.changes);
const { actionName } = useHeldActionNames();

const modalOpen = ref(false);
const applying = ref(false);

const runLabel = computed(() =>
	i18n.baseText('agents.testCopy.apply.start', {
		adjustToNumber: held.total.value,
		interpolate: { count: String(held.total.value) },
	}),
);

/** One change at a time, in the order the agent made them. Never retried. */
async function makeChanges() {
	if (!store) return;
	applying.value = true;
	try {
		await store.applyChanges(props.changes.map((change) => change.id));
	} finally {
		applying.value = false;
		// The row shows the result once the modal is gone.
		modalOpen.value = false;
	}
}

/** One action runs at once; two or more are confirmed first. */
function onRun() {
	if (props.changes.length === 1) void makeChanges();
	else modalOpen.value = true;
}

function isMessagePost(change: AgentTestChange): boolean {
	const text = props.messageText?.trim();
	return Boolean(text) && change.kind === 'message' && change.message?.text.trim() === text;
}

/** Actions in the order the agent made them, without a post that is the message itself. */
const ordered = computed(() =>
	[...sortChangesNewestFirst(props.changes)].reverse().filter((change) => !isMessagePost(change)),
);

const changeIds = computed(() => props.changes.map((change) => change.id).join(' '));
</script>

<template>
	<div
		:class="$style.turnChanges"
		:data-test-copy-change-ids="changeIds"
		data-testid="agent-test-copy-turn-changes"
	>
		<div :class="$style.list">
			<AgentTestCopyHeldRow
				v-if="messageLabel"
				:label="messageLabel"
				:open="openRow === MESSAGE_ROW"
				data-test-copy-message-row
				@toggle="toggle(MESSAGE_ROW)"
			>
				<template #icon><slot name="messageIcon" /></template>
				<slot name="message" />
			</AgentTestCopyHeldRow>
			<AgentTestCopyHeldRow
				v-for="change in ordered"
				:key="change.id"
				:label="actionName(change, { alsoPost: messageIsPost && Boolean(messageLabel) })"
				:open="openRow === change.id"
				:data-test-copy-change-id="change.id"
				@toggle="toggle(change.id)"
			>
				<template #icon><AgentTestCopyAppIcon :app-key="change.appKey" :size="16" /></template>
				<div :class="$style.preview">
					<AgentTestCopyChangePreview :change="change" />
				</div>
			</AgentTestCopyHeldRow>
		</div>
		<div v-if="held.canApply.value" :class="$style.actions">
			<N8nTooltip
				:content="i18n.baseText('agents.testCopy.turnChanges.runTooltip')"
				placement="bottom"
			>
				<N8nButton
					variant="outline"
					size="small"
					icon="play"
					:label="runLabel"
					:loading="applying && changes.length === 1"
					data-testid="agent-test-copy-apply"
					data-attr="agent-test-copy-apply"
					@click="onRun"
				/>
			</N8nTooltip>
		</div>
		<p
			v-else-if="held.attempted.value"
			:class="$style.noteText"
			data-testid="agent-test-copy-turn-changes-note"
		>
			{{ held.note.value }}
		</p>
		<AgentTestCopyApplyModal
			v-model:open="modalOpen"
			:changes="changes"
			:applying="applying"
			@confirm="makeChanges"
		/>
	</div>
</template>

<style lang="scss" module>
.turnChanges {
	display: flex;
	flex-direction: column;
	align-items: stretch;
	min-width: 0;
}

.list {
	display: flex;
	flex-direction: column;
	min-width: 0;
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
	margin: var(--spacing--2xs) 0 0;
	color: var(--text-color--subtle);
	font-size: var(--font-size--sm);
	line-height: var(--line-height--md);
	overflow-wrap: anywhere;
}

.actions {
	align-self: flex-start;
	margin: var(--spacing--xs) 0 0;
}
</style>

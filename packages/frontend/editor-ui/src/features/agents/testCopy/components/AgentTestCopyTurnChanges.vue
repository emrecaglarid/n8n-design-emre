<script setup lang="ts">
import type { AgentTestChange } from '@n8n/api-types';
import {
	N8nAiActivityStep,
	N8nButton,
	N8nIcon,
	N8nTooltip,
	type IconName,
} from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';
import { computed, ref } from 'vue';

import { useOptionalAgentTestCopyStore } from '../testCopy.store';
import { sortChangesNewestFirst } from '../testCopy.utils';
import { useHeldActionNames } from '../useHeldActionNames';
import { useTurnHeldActions } from '../useTurnHeldActions';
import AgentTestCopyApplyModal from './AgentTestCopyApplyModal.vue';
import AgentTestCopyChangePreview from './AgentTestCopyChangePreview.vue';

/**
 * The held actions of one assistant turn: plain rows under the reply, each
 * opening on what it would do, and the run button at the end.
 */
const props = defineProps<{ changes: AgentTestChange[] }>();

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

/** Actions in the order the agent made them. */
const ordered = computed(() => [...sortChangesNewestFirst(props.changes)].reverse());

function rowIcon(change: AgentTestChange): IconName {
	if (change.appliedAt) return 'check';
	if (store?.applyErrors[change.id]) return 'triangle-alert';
	return 'pause';
}

const changeIds = computed(() => props.changes.map((change) => change.id).join(' '));
</script>

<template>
	<div
		:class="$style.turnChanges"
		:data-test-copy-change-ids="changeIds"
		data-testid="agent-test-copy-turn-changes"
	>
		<N8nAiActivityStep
			v-for="change in ordered"
			:key="change.id"
			:label="actionName(change)"
			:data-test-copy-change-id="change.id"
		>
			<template #prefix>
				<N8nIcon :icon="rowIcon(change)" :size="14" :class="$style.rowIcon" />
			</template>
			<div :class="$style.preview">
				<AgentTestCopyChangePreview :change="change" />
			</div>
		</N8nAiActivityStep>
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
/* Rows take the full width, so a long name like "Send email to …" stays whole. */
.turnChanges {
	display: flex;
	flex-direction: column;
	align-items: stretch;
	gap: var(--spacing--5xs);

	/* The step button stops at 90% of the row; a held row may use the full width. */
	> [data-test-copy-change-id] > div > button {
		max-width: 100%;
	}
}

.rowIcon {
	flex-shrink: 0;
	color: var(--text-color--subtle);
}

.preview {
	max-width: min(calc(var(--spacing--5xl) * 2), 100%);
	margin: var(--spacing--3xs) 0 var(--spacing--xs);
}

.noteText {
	min-width: 0;
	margin: var(--spacing--3xs) 0 0;
	color: var(--text-color--subtle);
	font-size: var(--font-size--sm);
	line-height: var(--line-height--md);
	overflow-wrap: anywhere;
}

.actions {
	align-self: flex-start;
	margin: var(--spacing--2xs) 0 0;
}
</style>

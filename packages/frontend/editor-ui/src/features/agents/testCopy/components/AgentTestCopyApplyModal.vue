<script setup lang="ts">
import type { AgentTestChange } from '@n8n/api-types';
import { N8nButton, N8nScrollArea, N8nText } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';
import { computed } from 'vue';

import AgentModal from '../../components/modals/AgentModal.vue';
import { sortChangesNewestFirst } from '../testCopy.utils';
import { useHeldActionNames } from '../useHeldActionNames';
import AgentTestCopyAppIcon from './AgentTestCopyAppIcon.vue';

/** Asks before the changes of a test turn run in the real apps. */
const props = defineProps<{
	open: boolean;
	changes: AgentTestChange[];
	/** The changes are being made: the primary button loads and Cancel is disabled. */
	applying: boolean;
}>();

const emit = defineEmits<{
	'update:open': [open: boolean];
	confirm: [];
}>();

const i18n = useI18n();
const { actionTitle, actionDetail } = useHeldActionNames();

/** About six rows; more scroll inside the dialog. */
const LIST_MAX_HEIGHT = 'min(50vh, calc(var(--spacing--5xl) * 3))';

/** Actions in the order the agent made them. */
const actions = computed(() => [...sortChangesNewestFirst(props.changes)].reverse());
</script>

<template>
	<AgentModal
		:open="open"
		:title="i18n.baseText('agents.testCopy.apply.title')"
		:busy="applying"
		size="small"
		data-testid="agent-test-copy-apply-modal"
		@update:open="emit('update:open', $event)"
	>
		<N8nText tag="p" :class="$style.body">
			{{ i18n.baseText('agents.testCopy.apply.body') }}
		</N8nText>
		<!-- Long lists scroll here; the title, this line and the buttons stay in place. -->
		<div :class="$style.scroll">
			<N8nScrollArea :max-height="LIST_MAX_HEIGHT" type="auto">
				<ul :class="$style.list" data-testid="agent-test-copy-apply-list">
					<li v-for="change in actions" :key="change.id" :class="$style.item">
						<AgentTestCopyAppIcon :app-key="change.appKey" :size="16" :class="$style.icon" />
						<span :class="$style.itemText">
							<span :class="$style.title" :title="actionTitle(change)">{{
								actionTitle(change)
							}}</span>
							<span :class="$style.detail" :title="actionDetail(change)">{{
								actionDetail(change)
							}}</span>
						</span>
					</li>
				</ul>
			</N8nScrollArea>
		</div>
		<template #footerActions>
			<N8nButton
				variant="solid"
				:loading="applying"
				:label="
					i18n.baseText('agents.testCopy.apply.start', {
						adjustToNumber: changes.length,
						interpolate: { count: String(changes.length) },
					})
				"
				data-testid="agent-test-copy-apply-confirm"
				@click="emit('confirm')"
			/>
		</template>
	</AgentModal>
</template>

<style lang="scss" module>
.body {
	margin: 0 0 var(--spacing--sm);
}

/* The list sits between two lines, so it reads as one block when it scrolls. */
.scroll {
	border-block: var(--border-width) var(--border-style)
		var(--border-color--light, var(--border-color));
}

/* A plain list: the app icon marks each row, no bullet. A line between rows. */
.list {
	margin: 0;
	padding: 0;
	list-style: none;
}

.item {
	display: flex;
	align-items: flex-start;
	gap: var(--spacing--xs);
	padding: var(--spacing--xs) 0;

	& + & {
		border-top: var(--border-width) var(--border-style)
			var(--border-color--light, var(--border-color));
	}
}

/* Lines up with the title line. */
.icon {
	flex-shrink: 0;
	margin-top: var(--spacing--5xs);
}

.itemText {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--5xs);
	min-width: 0;
}

/* One line each, so every row has the same height. */
.title,
.detail {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.title {
	color: var(--text-color);
	font-size: var(--font-size--sm);
	font-weight: var(--font-weight--medium);
	line-height: var(--line-height--md);
}

.detail {
	color: var(--text-color--subtle);
	font-size: var(--font-size--xs);
	line-height: var(--line-height--md);
}
</style>

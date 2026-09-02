<script setup lang="ts">
import { ref } from 'vue';
import { N8nPopover } from '@n8n/design-system';

import ReviewerAvatarStack from './ReviewerAvatarStack.vue';
import ReviewersList from './ReviewersList.vue';

/**
 * The avatar stack as a trigger; the registry box floats beneath it. Pinned
 * top-right of the preview stage, where the removed "Only you" pill used to sit.
 */
withDefaults(
	defineProps<{
		scopeKey: string;
		theme?: 'light' | 'dark';
	}>(),
	{ theme: 'light' },
);

const emit = defineEmits<{ manage: [] }>();

const open = ref(false);

function onManage() {
	open.value = false;
	emit('manage');
}
</script>

<template>
	<N8nPopover
		:open="open"
		side="bottom"
		align="end"
		width="18.5rem"
		:enable-scrolling="false"
		suppress-auto-focus
		@update:open="open = $event"
	>
		<template #trigger>
			<ReviewerAvatarStack
				:scope-key="scopeKey"
				:theme="theme"
				interactive
				data-testid="reviewers-popover-trigger"
			/>
		</template>
		<template #content>
			<ReviewersList :scope-key="scopeKey" embedded @manage="onManage" />
		</template>
	</N8nPopover>
</template>

<script setup lang="ts">
/**
 * The top of the Improve tab: a short intro, then the models as rows, with the metrics as columns.
 * At launch and now come first, then the suggestions on a light tint. Our suggestion is selected
 * when the page opens, and the selected suggestion carries Apply to draft in its row. "Try another model" is the last row
 * of the suggestions, and adds a row that replays the examples first.
 */
import { useI18n } from '@n8n/i18n';

import AgentPanelHeader from '@/features/agents/components/AgentPanelHeader.vue';
import AgentQualityModelTable, {
	type ModelTableRow,
	type TryModelOption,
} from '@/features/agents/components/quality/AgentQualityModelTable.vue';

defineProps<{
	rows: ModelTableRow[];
	selectedId: string;
	/** The models you can still try. */
	tryOptions: TryModelOption[];
	/** An example stopped reaching its goal: the row of now leads to it. */
	needsYou?: boolean;
}>();

const emit = defineEmits<{
	select: [id: string];
	open: [id: string];
	remove: [id: string];
	apply: [];
	tryModel: [value: string];
	openConversation: [];
}>();

const i18n = useI18n();
</script>

<template>
	<section
		:class="$style.landing"
		aria-labelledby="agent-quality-models-title"
		data-test-id="agent-quality-landing"
	>
		<AgentPanelHeader
			header-id="agent-quality-models-title"
			:title="i18n.baseText('agentQuality.models.title')"
			:description="i18n.baseText('agentQuality.models.intro')"
		/>
		<AgentQualityModelTable
			:rows="rows"
			:selected-id="selectedId"
			:table-label="i18n.baseText('agentQuality.models.title')"
			:try-options="tryOptions"
			:needs-you="needsYou"
			@select="emit('select', $event)"
			@open="emit('open', $event)"
			@remove="emit('remove', $event)"
			@apply="emit('apply')"
			@try-model="emit('tryModel', $event)"
			@open-conversation="emit('openConversation')"
		/>
	</section>
</template>

<style module lang="scss">
.landing {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--sm);
	min-width: 0;
}
</style>

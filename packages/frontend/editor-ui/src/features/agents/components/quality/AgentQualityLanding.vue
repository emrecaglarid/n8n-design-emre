<script setup lang="ts">
/**
 * The top of the Improve tab: the models as rows, with the metrics as columns, and one callout
 * under them about the selected row. Our suggestion is selected when the page opens. The callout
 * says what a switch does and offers Apply to draft; with the model of now selected, it says the
 * agent stays as it is. "Try another model" adds a row that replays the examples first.
 */
import { N8nButton, N8nDropdownMenu, type DropdownMenuItemProps } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';
import { computed } from 'vue';

import AgentQualityCallout from '@/features/agents/components/quality/AgentQualityCallout.vue';
import AgentQualityModelTable, {
	type ModelTableRow,
} from '@/features/agents/components/quality/AgentQualityModelTable.vue';

export interface TryModelOption {
	value: string;
	label: string;
}

const props = defineProps<{
	rows: ModelTableRow[];
	selectedId: string;
	/** The callout: "Switch to gpt-5.4-mini", or "Keep gpt-5.4". */
	calloutTitle: string;
	/** One plain sentence under it: "81% cheaper, same goals on your examples". */
	calloutText?: string;
	/** The selected row is a switch, so the callout offers Apply to draft. */
	canApply: boolean;
	/** The models you can still try. */
	tryOptions: TryModelOption[];
	/** An example stopped reaching its goal: the callout leads to it. */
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

/**
 * The columns of the table, so the notch of the callout points up at the name column, where the
 * selected row starts.
 */
const GRID_COLUMNS = 'minmax(9rem, 1.6fr) repeat(3, minmax(0, 1fr)) var(--height--md)';

const tryItems = computed<Array<DropdownMenuItemProps<string>>>(() =>
	props.tryOptions.map((option) => ({ id: option.value, label: option.label })),
);
</script>

<template>
	<section
		:class="$style.landing"
		:aria-label="i18n.baseText('agentQuality.models.title')"
		data-test-id="agent-quality-landing"
	>
		<AgentQualityModelTable
			:rows="rows"
			:selected-id="selectedId"
			:table-label="i18n.baseText('agentQuality.models.title')"
			@select="emit('select', $event)"
			@open="emit('open', $event)"
			@remove="emit('remove', $event)"
		/>

		<AgentQualityCallout
			:text="calloutTitle"
			:subtitle="calloutText"
			icon="sparkles"
			:columns="GRID_COLUMNS"
			:notch-column="1"
			:class="$style.callout"
			data-test-id="agent-quality-model-callout"
		>
			<template #actions>
				<N8nButton
					v-if="needsYou"
					variant="solid"
					size="small"
					data-test-id="agent-quality-open-conversation"
					@click="emit('openConversation')"
					>{{ i18n.baseText('agentQuality.landing.openConversation') }}</N8nButton
				>
				<template v-else>
					<N8nDropdownMenu
						:items="tryItems"
						:disabled="!tryItems.length"
						placement="bottom-end"
						data-test-id="agent-quality-try-model"
						@select="emit('tryModel', $event)"
					>
						<template #trigger>
							<N8nButton
								variant="outline"
								size="small"
								icon="plus"
								:disabled="!tryItems.length"
								data-test-id="agent-quality-try-another"
								>{{ i18n.baseText('agentQuality.models.tryAnother') }}</N8nButton
							>
						</template>
					</N8nDropdownMenu>
					<N8nButton
						v-if="canApply"
						variant="solid"
						size="small"
						data-test-id="agent-quality-use"
						@click="emit('apply')"
						>{{ i18n.baseText('agentQuality.landing.apply') }}</N8nButton
					>
				</template>
			</template>
		</AgentQualityCallout>
	</section>
</template>

<style module lang="scss">
.landing {
	display: flex;
	flex-direction: column;
	min-width: 0;
}

// Room for the notch over the table.
.callout {
	margin-top: var(--spacing--sm);
}
</style>

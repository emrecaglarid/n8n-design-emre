<script setup lang="ts">
/**
 * The quiet line at the top of an open example: its goal, which the builder can edit in place, and
 * the result of the last check, which links to that comparison in Quality.
 * PROTOTYPE: the goal lives in the local store until the backend stores one for each example.
 */
import { N8nIcon, N8nInlineTextEdit, N8nLink, N8nText } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';
import { computed, onMounted } from 'vue';

import { convertToDisplayDate } from '@/app/utils/formatters/dateFormatter';
import { useAgentComparisonsStore } from '@/features/agents/agentComparisons.store';
import { useAgentQualityLocalStore } from '@/features/agents/agentQualityLocal.store';
import { AGENT_BUILDER_VIEW, QUALITY_SECTION_KEY } from '@/features/agents/constants';
import { exampleLastResult } from '@/features/agents/utils/example-result';
import { SAMPLE_QUALITY } from '@/features/agents/utils/qualitySample';

const props = defineProps<{
	projectId: string;
	agentId: string;
	threadId: string;
	firstMessage: string;
}>();

const i18n = useI18n();
const local = useAgentQualityLocalStore();
const comparisonsStore = useAgentComparisonsStore();

const goal = computed(() => local.goalFor(props.threadId, props.firstMessage));

function onGoalChange(value: string) {
	const next = value.trim();
	if (next) local.setGoal(props.threadId, next);
}

onMounted(async () => {
	try {
		await comparisonsStore.list(props.projectId, props.agentId);
		await Promise.all(
			comparisonsStore.summaries
				.filter((item) => item.status === 'completed' && !comparisonsStore.reports[item.id])
				.map(
					async (item) =>
						await comparisonsStore
							.load(props.projectId, props.agentId, item.id)
							.catch(() => undefined),
				),
		);
	} catch {
		// Without comparisons the line says that no check ran yet.
	}
});

const latestCheck = SAMPLE_QUALITY.checks.at(-1)?.at;
const result = computed(() =>
	exampleLastResult(
		props.threadId,
		Object.values(comparisonsStore.reports),
		SAMPLE_QUALITY.failures,
		latestCheck,
	),
);

const resultText = computed(() => {
	const value = result.value;
	if (!value) return i18n.baseText('agentSessions.example.notChecked');
	if (value.kind === 'reached') return i18n.baseText('agentSessions.example.lastReached');
	return i18n.baseText('agentSessions.example.notReachedSince', {
		interpolate: { date: convertToDisplayDate(value.since).date },
	});
});

const resultRoute = computed(() =>
	result.value
		? {
				name: AGENT_BUILDER_VIEW,
				params: { projectId: props.projectId, agentId: props.agentId },
				query: { section: QUALITY_SECTION_KEY, comparison: result.value.comparisonId },
			}
		: undefined,
);
</script>

<template>
	<div :class="$style.line" data-test-id="agent-example-goal-line">
		<div :class="$style.goal">
			<N8nText size="small" color="text-light" :class="$style.label">{{
				i18n.baseText('agentSessions.example.goal')
			}}</N8nText>
			<N8nInlineTextEdit
				:model-value="goal"
				:max-length="200"
				max-width="40rem"
				:min-width="160"
				:title="i18n.baseText('agentSessions.example.goalAutoWritten')"
				:aria-label="i18n.baseText('agentSessions.example.goalEdit')"
				data-test-id="agent-example-goal"
				@update:model-value="onGoalChange"
			/>
		</div>
		<span
			:class="$style.result"
			:data-result="result?.kind ?? 'none'"
			data-test-id="agent-example-result"
		>
			<N8nIcon
				v-if="result"
				:icon="result.kind === 'reached' ? 'circle-check' : 'circle-x'"
				size="small"
				:class="result.kind === 'reached' ? $style.reached : $style.notReached"
			/>
			<N8nLink v-if="resultRoute" :to="resultRoute" size="small" theme="text">{{
				resultText
			}}</N8nLink>
			<N8nText v-else size="small" color="text-light">{{ resultText }}</N8nText>
		</span>
	</div>
</template>

<style module lang="scss">
.line {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: var(--spacing--2xs) var(--spacing--md);
	padding: var(--spacing--2xs) var(--spacing--lg);
	border-bottom: var(--border-width) var(--border-style) var(--border-color);
}

.goal {
	display: flex;
	align-items: center;
	gap: var(--spacing--3xs);
	min-width: 0;
	font-size: var(--font-size--sm);
}

.label {
	flex-shrink: 0;
}

.result {
	display: inline-flex;
	align-items: center;
	gap: var(--spacing--4xs);
	white-space: nowrap;
}

.reached {
	color: var(--color--success);
}

.notReached {
	color: var(--color--danger);
}
</style>

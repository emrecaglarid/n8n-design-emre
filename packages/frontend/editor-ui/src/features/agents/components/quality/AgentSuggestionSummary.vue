<script setup lang="ts">
/**
 * The static summary of a suggestion: one sentence, the numbers of the model the agent uses and of
 * the candidate, and two buttons. The Inbox card, the Slack message and "Worth a look" all show it,
 * so the numbers, the green of the better side and the buttons match the comparison block.
 */
import { N8nButton, N8nText } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';
import { computed } from 'vue';

import type { QualitySuggestionFacts } from '@/features/agents/composables/useAgentQuality';
import { shortModelKey } from '@/features/agents/utils/case-title';
import { comparisonBlockMetrics } from '@/features/agents/utils/comparison-format';
import { costShareKey } from '@/features/agents/utils/quality-verdict';

const props = withDefaults(
	defineProps<{
		facts: QualitySuggestionFacts;
		/** `compact` drops the numbers, for a narrow row. */
		density?: 'default' | 'compact';
	}>(),
	{ density: 'default' },
);

const emit = defineEmits<{ compare: []; use: [] }>();

const i18n = useI18n();

const current = computed(() => shortModelKey(props.facts.baseline.modelKey));
const candidate = computed(() => shortModelKey(props.facts.candidate.modelKey));

const headline = computed(() => {
	const { baseline, candidate: next } = props.facts;
	const sameGoals = next.achieved >= baseline.achieved;
	const share = costShareKey(baseline.meanCostUsd, next.meanCostUsd);
	if (sameGoals && share) {
		return i18n.baseText('agentQuality.suggestion.sameGoalsShare', {
			interpolate: {
				model: candidate.value,
				share: i18n.baseText(`agentQuality.share.${share}`),
			},
		});
	}
	const percent =
		baseline.meanCostUsd && next.meanCostUsd !== null
			? Math.round((1 - next.meanCostUsd / baseline.meanCostUsd) * 100)
			: 0;
	return i18n.baseText('agentQuality.suggestion.sameGoalsPercent', {
		interpolate: { model: candidate.value, percent: String(percent) },
	});
});

const metrics = computed(() =>
	comparisonBlockMetrics(props.facts.baseline, props.facts.candidate, {
		reached: (achieved, runs) =>
			i18n.baseText('agentComparison.block.reached', { interpolate: { achieved, runs } }),
		reachedCaption: i18n.baseText('agentComparison.block.reachedCaption'),
		perConversation: i18n.baseText('agentComparison.block.perConversation'),
		unknown: i18n.baseText('agentComparison.unknown'),
	}).filter((metric) => metric.id !== 'time'),
);

const SIDES = ['now', 'trying'] as const;
const sideName = (side: (typeof SIDES)[number]) =>
	side === 'now' ? current.value : candidate.value;
</script>

<template>
	<div :class="$style.summary" data-test-id="agent-suggestion-summary">
		<N8nText tag="p" color="text-dark" :class="$style.headline">{{ headline }}</N8nText>

		<dl v-if="density === 'default'" :class="$style.rows">
			<div v-for="side in SIDES" :key="side" :class="$style.row" :data-side="side">
				<dt>
					<N8nText size="small" color="text-base" :class="$style.model">{{
						sideName(side)
					}}</N8nText>
				</dt>
				<dd :class="$style.values">
					<span
						v-for="metric in metrics"
						:key="metric.id"
						:class="[$style.metric, { [$style.win]: metric.better === side }]"
						:data-metric="metric.id"
						:data-better="metric.better === side || undefined"
					>
						<N8nText
							size="small"
							:color="metric.better === side ? 'success' : 'text-dark'"
							:class="$style.value"
							>{{ metric[side] }}</N8nText
						>
						<N8nText v-if="metric.caption" size="small" color="text-light">{{
							metric.caption
						}}</N8nText>
					</span>
				</dd>
			</div>
		</dl>

		<div :class="$style.actions">
			<N8nButton
				variant="outline"
				size="small"
				data-test-id="agent-suggestion-compare"
				@click="emit('compare')"
				>{{ i18n.baseText('agentQuality.suggestion.compare') }}</N8nButton
			>
			<N8nButton
				variant="solid"
				size="small"
				data-test-id="agent-suggestion-use"
				@click="emit('use')"
				>{{
					i18n.baseText('agentComparison.block.use', { interpolate: { model: candidate } })
				}}</N8nButton
			>
		</div>
	</div>
</template>

<style module lang="scss">
.summary {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--xs);
	min-width: 0;
}

.headline {
	margin: 0;
	font-weight: var(--font-weight--medium);
	line-height: var(--line-height--xl);
	text-wrap: pretty;
}

.rows {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--4xs);
	margin: 0;
}

.row {
	display: grid;
	grid-template-columns: minmax(7rem, max-content) 1fr;
	align-items: baseline;
	gap: var(--spacing--xs);
}

.model {
	white-space: nowrap;
}

.values {
	display: flex;
	flex-wrap: wrap;
	gap: var(--spacing--4xs) var(--spacing--xs);
	margin: 0;
}

// The same number chip as the comparison block, so the better side reads the same everywhere.
.metric {
	display: inline-flex;
	align-items: baseline;
	gap: var(--spacing--4xs);
	margin-inline: calc(-1 * var(--spacing--4xs));
	padding: var(--spacing--5xs) var(--spacing--4xs);
	border-radius: var(--radius--2xs);
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
}

.value {
	font-weight: var(--font-weight--medium);
}

.win {
	background: var(--background--success);
}

.actions {
	display: flex;
	flex-wrap: wrap;
	gap: var(--spacing--xs);
}
</style>

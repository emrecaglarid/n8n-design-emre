<script setup lang="ts">
/**
 * "What's new": the full story of one improvement. The title comes first,
 * then a card with the replayed sessions and one of them before and after,
 * then a card with the change to the instructions. The actions stay at the
 * bottom.
 */
import { computed, onMounted, ref, useTemplateRef, watch } from 'vue';
import type { AgentTwinDismissReason, AgentTwinReport } from '@n8n/api-types';
import {
	N8nButton,
	N8nDropdownMenu,
	N8nHeading,
	N8nIcon,
	N8nIconButton,
	N8nPopover,
	N8nText,
	N8nTooltip,
	type DropdownMenuItemProps,
} from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';

import { condenseParagraphDiff, diffParagraphs } from '../utils/twinWordDiff';
import {
	TWIN_OUTCOME_GROUPS,
	TWIN_OUTCOME_ICONS,
	TWIN_OUTCOME_LEGEND_KEYS,
	TWIN_OUTCOME_ORDER,
	TWIN_OUTCOME_STATUS_KEYS,
	orderTwinRows,
	twinRowOutcome,
} from '../utils/twinOutcome';
import AgentTwinCompareBlock, { type TwinCompareMode } from './AgentTwinCompareBlock.vue';
import AgentTwinComparison from './AgentTwinComparison.vue';
import AgentTwinParagraphDiff from './AgentTwinParagraphDiff.vue';
import AgentTwinSessionDrawer from './AgentTwinSessionDrawer.vue';

const props = defineProps<{
	projectId: string;
	agentId: string;
	report: AgentTwinReport;
	/** No `agent:update`: the details show, but nothing can be changed. */
	disabled?: boolean;
	action?: 'accept' | 'dismiss';
}>();

const emit = defineEmits<{
	back: [];
	accept: [];
	dismiss: [reason: AgentTwinDismissReason];
}>();

const i18n = useI18n();
const backButton = useTemplateRef<{ $el?: HTMLElement }>('backButton');

const selected = ref(0);
// The sessions are the evidence, not the decision, so they start folded.
const showSessions = ref(false);
const instructionsMode = ref<TwinCompareMode>('changes');
const sessionThreadId = ref<string | null>(null);

const rows = computed(() => orderTwinRows(props.report.rows));
const selectedRow = computed(() => rows.value[selected.value]);

watch(
	() => props.report,
	() => {
		selected.value = 0;
		sessionThreadId.value = null;
	},
);

const count = (n: number) => ({ adjustToNumber: n, interpolate: { count: String(n) } });

const testedTitle = computed(() =>
	i18n.baseText('agents.builder.twin.details.tested', count(rows.value.length)),
);

// Only the outcomes that happened, in the order of the bar.
const legend = computed(() => {
	const outcomes = rows.value.map(twinRowOutcome);
	return TWIN_OUTCOME_ORDER.map((outcome) => ({
		outcome,
		icon: TWIN_OUTCOME_ICONS[outcome],
		n: outcomes.filter((value) => value === outcome).length,
	}))
		.filter((item) => item.n > 0)
		.map((item) => ({
			...item,
			text: i18n.baseText(TWIN_OUTCOME_LEGEND_KEYS[item.outcome], count(item.n)),
		}));
});

// One segment per replayed session, in groups. `rows` is already in this order,
// so a segment's index is its row's index.
const groups = computed(() => {
	const segments = rows.value.map((row, index) => {
		const outcome = twinRowOutcome(row);
		return {
			index,
			outcome,
			title: row.sessionTitle,
			icon: TWIN_OUTCOME_ICONS[outcome],
			label: i18n.baseText('agents.builder.twin.results.chip', {
				interpolate: {
					title: row.sessionTitle,
					outcome: i18n.baseText(TWIN_OUTCOME_STATUS_KEYS[outcome]),
				},
			}),
		};
	});
	return TWIN_OUTCOME_GROUPS.map((outcomes) =>
		segments.filter((segment) => outcomes.includes(segment.outcome)),
	).filter((group) => group.length > 0);
});

const selectNext = () => {
	if (rows.value.length === 0) return;
	selected.value = (selected.value + 1) % rows.value.length;
};

const howCheckedTitle = computed(() => i18n.baseText('agents.builder.twin.howChecked.title'));

const howCheckedSteps = computed(() => [
	i18n.baseText('agents.builder.twin.howChecked.read'),
	i18n.baseText('agents.builder.twin.howChecked.found'),
	i18n.baseText('agents.builder.twin.howChecked.copy'),
	i18n.baseText('agents.builder.twin.howChecked.replay'),
	i18n.baseText('agents.builder.twin.howChecked.compare'),
]);

const instructionParts = computed(() =>
	condenseParagraphDiff(
		diffParagraphs(props.report.currentInstructions ?? '', props.report.twinInstructions ?? ''),
	),
);

const sessionTitle = computed(
	() => rows.value.find((row) => row.threadId === sessionThreadId.value)?.sessionTitle ?? '',
);

const dismissItems = computed<Array<DropdownMenuItemProps<AgentTwinDismissReason>>>(() => [
	{ id: 'not_now', label: i18n.baseText('agents.builder.twin.dismiss.notNow') },
	{ id: 'not_a_problem', label: i18n.baseText('agents.builder.twin.dismiss.notAProblem') },
]);

// The view replaced the tile in place, so focus moves into it.
onMounted(() => {
	backButton.value?.$el?.focus?.();
});
</script>

<template>
	<div :class="$style.view">
		<div>
			<N8nButton
				ref="backButton"
				variant="outline"
				size="small"
				icon="arrow-left"
				data-testid="agent-twin-back"
				@click="emit('back')"
			>
				{{ i18n.baseText('agents.builder.twin.details.back') }}
			</N8nButton>
		</div>

		<article
			:class="$style.details"
			data-testid="agent-twin-details"
			:aria-busy="action !== undefined"
		>
			<N8nHeading
				v-if="report.title"
				tag="h2"
				size="2xlarge"
				bold
				color="text-dark"
				:class="$style.headline"
				data-testid="agent-twin-title"
			>
				{{ report.title }}
			</N8nHeading>

			<section :class="$style.card" data-testid="agent-twin-sessions">
				<div :class="$style.sessions">
					<div :class="$style.cardHeader">
						<N8nHeading
							tag="h3"
							size="large"
							bold
							color="text-dark"
							:class="$style.flush"
							data-testid="agent-twin-tested"
						>
							{{ testedTitle }}
						</N8nHeading>
						<N8nPopover side="bottom" align="start" width="22rem">
							<template #trigger>
								<span :class="$style.triggerWrapper">
									<N8nTooltip :content="howCheckedTitle">
										<N8nIconButton
											variant="ghost"
											size="small"
											icon="info"
											:aria-label="howCheckedTitle"
											data-testid="agent-twin-how-checked-toggle"
										/>
									</N8nTooltip>
								</span>
							</template>
							<template #content>
								<ol :class="$style.steps" data-testid="agent-twin-how-checked">
									<li v-for="(text, i) in howCheckedSteps" :key="i">
										<N8nText color="text-dark">{{ text }}</N8nText>
									</li>
								</ol>
							</template>
						</N8nPopover>
						<N8nIconButton
							variant="ghost"
							size="small"
							:icon="showSessions ? 'chevron-up' : 'chevron-down'"
							:aria-label="
								i18n.baseText(
									showSessions
										? 'agents.builder.twin.sessions.hide'
										: 'agents.builder.twin.sessions.show',
								)
							"
							:aria-expanded="showSessions"
							:class="$style.fold"
							data-testid="agent-twin-sessions-toggle"
							@click="showSessions = !showSessions"
						/>
					</div>

					<ul v-if="!showSessions" :class="$style.legend" data-testid="agent-twin-legend">
						<li
							v-for="item in legend"
							:key="item.outcome"
							:class="$style.legendItem"
							:data-legend="item.outcome"
							data-testid="agent-twin-legend-item"
						>
							<N8nIcon :icon="item.icon" :size="14" :class="$style[item.outcome]" />
							<N8nText color="text-base">{{ item.text }}</N8nText>
						</li>
					</ul>

					<div
						v-else
						:class="$style.bar"
						role="group"
						:aria-label="i18n.baseText('agents.builder.twin.results.label')"
						data-testid="agent-twin-results"
					>
						<div
							v-for="(group, g) in groups"
							:key="g"
							:class="$style.barGroup"
							:style="{ flexGrow: group.length }"
							data-testid="agent-twin-bar-group"
						>
							<N8nTooltip
								v-for="segment in group"
								:key="segment.index"
								:content="segment.title"
								as-child
							>
								<button
									type="button"
									:class="[$style.segment, $style[segment.outcome]]"
									:aria-pressed="segment.index === selected"
									:aria-label="segment.label"
									:data-outcome="segment.outcome"
									data-testid="agent-twin-segment"
									@click="selected = segment.index"
								>
									<N8nIcon :icon="segment.icon" :size="14" />
								</button>
							</N8nTooltip>
						</div>
					</div>
				</div>

				<AgentTwinComparison
					v-if="showSessions && selectedRow"
					:row="selectedRow"
					@show-session="sessionThreadId = $event"
					@next="selectNext"
				/>
			</section>

			<section v-if="report.twinInstructions" :class="$style.card">
				<AgentTwinCompareBlock v-model:mode="instructionsMode" test-id="agent-twin-instructions">
					<template #label>
						<N8nHeading
							tag="h3"
							size="large"
							bold
							color="text-dark"
							:class="$style.flush"
							data-testid="agent-twin-instructions-title"
						>
							{{ i18n.baseText('agents.builder.twin.instructions.title') }}
						</N8nHeading>
					</template>
					<template #before>
						<AgentTwinParagraphDiff
							v-if="instructionsMode === 'changes'"
							:parts="instructionParts"
							side="before"
						/>
						<p v-else :class="$style.plain">{{ report.currentInstructions }}</p>
					</template>
					<template #after>
						<AgentTwinParagraphDiff
							v-if="instructionsMode === 'changes'"
							:parts="instructionParts"
							side="after"
						/>
						<p v-else :class="$style.plain">{{ report.twinInstructions }}</p>
					</template>
				</AgentTwinCompareBlock>
			</section>

			<footer :class="$style.footer">
				<hr :class="$style.divider" />
				<div :class="$style.footerRow">
					<N8nText
						tag="p"
						color="text-base"
						:class="$style.flush"
						data-testid="agent-twin-footer-note"
					>
						{{ i18n.baseText('agents.builder.twin.footer.note') }}
					</N8nText>
					<div :class="$style.actions">
						<N8nDropdownMenu
							:items="dismissItems"
							placement="top-end"
							:disabled="disabled || action !== undefined"
							data-testid="agent-twin-dismiss-menu"
							@select="emit('dismiss', $event)"
						>
							<template #trigger>
								<N8nButton
									variant="outline"
									:loading="action === 'dismiss'"
									:disabled="disabled || action !== undefined"
									data-testid="agent-twin-dismiss"
									data-attr="agent-twin-dismiss"
								>
									{{ i18n.baseText('agents.builder.twin.dismiss') }}
								</N8nButton>
							</template>
						</N8nDropdownMenu>
						<N8nButton
							variant="solid"
							:loading="action === 'accept'"
							:disabled="disabled || action !== undefined"
							data-testid="agent-twin-accept"
							data-attr="agent-twin-accept"
							@click="emit('accept')"
						>
							{{ i18n.baseText('agents.builder.twin.accept') }}
						</N8nButton>
					</div>
				</div>
			</footer>
		</article>

		<AgentTwinSessionDrawer
			:project-id="projectId"
			:agent-id="agentId"
			:thread-id="sessionThreadId"
			:title="sessionTitle"
			@close="sessionThreadId = null"
		/>
	</div>
</template>

<style lang="scss" module>
.view {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--md);
}

// One rhythm: lg between the page parts, md inside a card, 2xs inside a group.
.details {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--lg);
	padding-bottom: var(--spacing--lg);
}

.flush {
	margin: 0;
}

.headline {
	margin: 0;
	text-wrap: balance;
}

.card {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--md);
	min-width: 0;
	padding: var(--spacing--lg);
	border: var(--border);
	border-radius: var(--radius--lg);
	background-color: var(--background--surface);
}

.sessions {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--sm);
}

.cardHeader {
	display: flex;
	align-items: center;
	gap: var(--spacing--4xs);
}

.triggerWrapper {
	display: inline-flex;
}

.fold {
	margin-inline-start: auto;
}

.steps {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--2xs);
	margin: 0;
	padding: var(--spacing--sm) var(--spacing--sm) var(--spacing--sm) var(--spacing--lg);
}

.legend {
	display: flex;
	flex-wrap: wrap;
	gap: var(--spacing--2xs) var(--spacing--md);
	margin: 0;
	padding: 0;
	list-style: none;
}

.legendItem {
	display: inline-flex;
	align-items: center;
	gap: var(--spacing--3xs);
	font-variant-numeric: tabular-nums;
}

// One track; the segment radius plus the track padding gives the track radius.
.bar {
	display: flex;
	padding: var(--spacing--4xs);
	border: var(--border);
	border-radius: var(--radius--sm);
	background-color: var(--background--surface);
}

.barGroup {
	display: flex;
	flex-basis: 0;
	gap: var(--spacing--4xs);
	min-width: 0;

	& + & {
		margin-inline-start: var(--spacing--4xs);
		padding-inline-start: var(--spacing--4xs);
		border-inline-start: var(--border-width) solid var(--border-color);
	}
}

.segment {
	display: inline-flex;
	flex: 1 1 0;
	align-items: center;
	justify-content: center;
	min-width: var(--spacing--md);
	height: var(--spacing--xl);
	padding: 0;
	border: 0;
	border-radius: var(--radius);
	background-color: var(--background--subtle);
	cursor: pointer;
	transition: box-shadow var(--duration--snappy) ease;

	@media (hover: hover) and (pointer: fine) {
		&:hover {
			box-shadow: inset 0 0 0 var(--border-width) var(--border-color--strong);
		}
	}

	&[aria-pressed='true'],
	&[aria-pressed='true']:hover {
		box-shadow: inset 0 0 0 calc(var(--border-width) * 2) var(--text-color);
	}

	&:focus-visible {
		outline: var(--focus--border-width) solid var(--focus--border-color);
		outline-offset: var(--spacing--5xs);
	}
}

// Icon colours, shared by the bar and the legend.
.fixed {
	color: var(--icon-color--success);
}

.notFixed,
.worse {
	color: var(--icon-color--danger);
}

.unchanged {
	color: var(--text-color--subtle);
}

.segment.fixed {
	background-color: var(--background--success);
}

.segment.notFixed,
.segment.worse {
	background-color: var(--background--danger);
}

.divider {
	margin: 0;
	border: 0;
	border-top: var(--border-width) solid var(--border-color);
}

.plain {
	margin: 0;
	font-size: var(--font-size--sm);
	line-height: var(--line-height--xl);
	white-space: pre-wrap;
	overflow-wrap: anywhere;
}

.footer {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--md);
}

.footerRow {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: var(--spacing--sm);
}

.actions {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--spacing--2xs);
	margin-inline-start: auto;
}
</style>

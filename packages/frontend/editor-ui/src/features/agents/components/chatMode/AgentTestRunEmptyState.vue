<script setup lang="ts">
import { N8nIcon, N8nText } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';
import { computed } from 'vue';

import type { AgentJsonConfig } from '../../types';
import AgentPersonalisationIcon from '../AgentPersonalisationIcon.vue';
import AgentHeldActionIcon from './AgentHeldActionIcon.vue';
import {
	DEFAULT_SIMULATED_SLACK,
	encodeSimulatedSlack,
	safeTestingVariants,
	simulatedSlackDraft,
} from './safeTestingVariants';

const props = withDefaults(
	defineProps<{
		agentConfig: AgentJsonConfig | null;
		agentName?: string;
		starterPrompts?: string[];
	}>(),
	{
		agentName: undefined,
		starterPrompts: undefined,
	},
);

const emit = defineEmits<{
	'select-prompt': [prompt: string];
}>();

const i18n = useI18n();

const resolvedName = computed(() => (props.agentConfig?.name || props.agentName || '').trim());

const isNewIntro = computed(() => safeTestingVariants.intro === 'new');
/** The container landing: only the avatar and the name here; the rest sits with the composer. */
const isContainer = computed(() => safeTestingVariants.intro === 'container');

const introLine = computed(() =>
	i18n.baseText('agents.testRun.explore.intro', {
		interpolate: { agentName: resolvedName.value || 'this agent' },
	}),
);

const slackChipLabel = computed(() =>
	i18n.baseText('agents.testRun.explore.slack.currentChip', {
		interpolate: { channel: DEFAULT_SIMULATED_SLACK.channel },
	}),
);

function sendSimulatedSlack() {
	emit('select-prompt', encodeSimulatedSlack(DEFAULT_SIMULATED_SLACK));
}

function startSlackMode() {
	simulatedSlackDraft.active = !simulatedSlackDraft.active;
}

const title = computed(() =>
	isNewIntro.value || isContainer.value
		? resolvedName.value || i18n.baseText('agents.testRun.holdReplay.emptyState.titleFallback')
		: resolvedName.value
			? i18n.baseText('agents.testRun.holdReplay.emptyState.title', {
					interpolate: { agentName: resolvedName.value },
				})
			: i18n.baseText('agents.testRun.holdReplay.emptyState.titleFallback'),
);

const chips = computed<string[]>(() => {
	if (props.starterPrompts && props.starterPrompts.length > 0) {
		return props.starterPrompts;
	}
	return [
		i18n.baseText('agents.testRun.holdReplay.emptyState.defaultStarter.summarize'),
		i18n.baseText('agents.testRun.holdReplay.emptyState.defaultStarter.draft'),
	];
});
</script>

<template>
	<div :class="$style.emptyState" data-testid="agent-test-run-empty-state">
		<div :class="$style.hero">
			<AgentPersonalisationIcon
				:personalisation="props.agentConfig?.personalisation"
				:class="$style.icon"
				:size="56"
			/>
			<N8nText tag="h3" step="xl" :class="$style.title" data-testid="agent-test-run-empty-title">
				{{ title }}
			</N8nText>
			<ul
				v-if="!isNewIntro && !isContainer"
				:class="$style.bullets"
				data-testid="agent-test-run-empty-bullets"
			>
				<li :class="$style.bullet">
					<span :class="$style.bulletIcon" aria-hidden="true">
						<N8nIcon icon="check" :size="12" />
					</span>
					<span>{{ i18n.baseText('agents.testRun.holdReplay.emptyState.bulletReads') }}</span>
				</li>
				<li :class="$style.bullet">
					<span :class="$style.bulletIcon" aria-hidden="true">
						<N8nIcon icon="pause" :size="12" />
					</span>
					<span>{{ i18n.baseText('agents.testRun.holdReplay.emptyState.bulletHolds') }}</span>
				</li>
			</ul>
		</div>
		<p v-if="isNewIntro" :class="$style.introLine" data-testid="agent-test-run-intro-line">
			<N8nIcon icon="shield-check" :size="14" :class="$style.introIcon" />
			<span>{{ introLine }}</span>
		</p>
		<div
			v-if="chips.length > 0 && !isContainer"
			:class="$style.chips"
			data-testid="agent-test-run-starter-chips"
		>
			<button
				v-for="(prompt, index) in chips"
				:key="`${index}-${prompt}`"
				type="button"
				:class="$style.chip"
				data-testid="agent-test-run-starter-chip"
				@click="emit('select-prompt', prompt)"
			>
				{{ prompt }}
			</button>
			<!-- Today: the Slack starter looks like any other chip. -->
			<button
				v-if="safeTestingVariants.slack === 'current'"
				type="button"
				:class="$style.chip"
				@click="emit('select-prompt', DEFAULT_SIMULATED_SLACK.text)"
			>
				{{ slackChipLabel }}
			</button>
			<!-- Direction B: a Slack chip that turns the composer into a simulated Slack message. -->
			<button
				v-if="safeTestingVariants.slack === 'mode'"
				type="button"
				:class="[
					$style.chip,
					$style.slackChip,
					simulatedSlackDraft.active && $style.slackChipActive,
				]"
				:aria-pressed="simulatedSlackDraft.active"
				@click="startSlackMode"
			>
				<AgentHeldActionIcon
					:action="{ icon: 'message-square', nodeType: 'n8n-nodes-base.slack' }"
					:size="12"
				/>
				{{ i18n.baseText('agents.testRun.explore.slack.modeChip') }}
			</button>
		</div>
		<!-- Direction A: a separate row for simulated incoming messages, under the prompts. -->
		<div
			v-if="safeTestingVariants.slack === 'row' && !isContainer"
			:class="$style.simulateRow"
			data-testid="agent-test-run-simulate-row"
		>
			<span :class="$style.simulateLabel">
				{{ i18n.baseText('agents.testRun.explore.slack.rowLabel') }}
			</span>
			<button type="button" :class="$style.simulateButton" @click="sendSimulatedSlack">
				<AgentHeldActionIcon
					:action="{ icon: 'message-square', nodeType: 'n8n-nodes-base.slack' }"
					:size="14"
				/>
				<span :class="$style.simulateText">
					<span :class="$style.simulateTitle">
						{{
							i18n.baseText('agents.testRun.explore.slack.rowTitle', {
								interpolate: { channel: DEFAULT_SIMULATED_SLACK.channel },
							})
						}}
					</span>
					<span :class="$style.simulateHint">
						{{ i18n.baseText('agents.testRun.explore.slack.rowHint') }}
					</span>
				</span>
				<N8nIcon icon="arrow-right" :size="14" :class="$style.simulateArrow" />
			</button>
		</div>
	</div>
</template>

<style module lang="scss">
@use '@n8n/design-system/css/mixins/focus';
@use '@n8n/design-system/css/mixins/motion';

/* The hero sits in the middle of the free space. The starters stay by the composer. */
.emptyState {
	display: flex;
	flex: 1;
	flex-direction: column;
	min-height: 100%;
	padding: var(--spacing--lg) var(--spacing--sm) var(--spacing--xs);
	box-sizing: border-box;
}

.hero {
	display: flex;
	flex: 1;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	text-align: center;

	> * {
		@include motion.fade-in-up;
		animation-fill-mode: backwards;
	}

	> :nth-child(2) {
		animation-delay: 0.1s;
	}

	> :nth-child(3) {
		animation-delay: 0.2s;
	}
}

.icon {
	margin-bottom: var(--spacing--sm);
}

.title {
	margin: 0 0 var(--spacing--xs);
	font-weight: var(--font-weight--medium);
	text-wrap: balance;
}

.bullets {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--3xs);
	margin: 0;
	padding: 0;
	list-style: none;
	text-align: start;
}

.bullet {
	display: flex;
	align-items: center;
	gap: var(--spacing--2xs);
	color: var(--text-color--subtle);
	font-size: var(--font-size--sm);
	line-height: var(--line-height--md);
}

.bulletIcon {
	display: inline-flex;
	flex-shrink: 0;
	align-items: center;
	justify-content: center;
	width: var(--spacing--md);
	height: var(--spacing--md);
	border-radius: var(--radius--full);
	background: var(--background--subtle);
	color: var(--text-color--subtle);
}

.introLine {
	display: flex;
	align-items: flex-start;
	gap: var(--spacing--3xs);
	margin: var(--spacing--md) 0 0;
	color: var(--text-color);
	font-size: var(--font-size--sm);
	line-height: var(--line-height--md);
	text-wrap: pretty;
}

.introIcon {
	flex-shrink: 0;
	margin-top: var(--spacing--5xs);
	color: var(--color--success);
}

.introLine + .chips {
	padding-top: var(--spacing--xs);
}

.slackChip {
	display: inline-flex;
	align-items: center;
	gap: var(--spacing--4xs);
	border-style: dashed;
	border-color: var(--border-color--strong);
}

.slackChipActive {
	border-style: solid;
	border-color: var(--color--primary);
	background: var(--background--active);
}

.simulateRow {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--3xs);
	margin-top: var(--spacing--sm);
	padding-top: var(--spacing--xs);
	border-top: var(--border);
}

.simulateLabel {
	color: var(--text-color--subtle);
	font-size: var(--font-size--2xs);
	font-weight: var(--font-weight--medium);
}

.simulateButton {
	display: flex;
	align-items: center;
	gap: var(--spacing--2xs);
	padding: var(--spacing--2xs) var(--spacing--xs);
	border: var(--border-width) dashed var(--border-color--strong);
	border-radius: var(--radius--lg);
	background: var(--background--surface);
	color: var(--text-color);
	font: inherit;
	text-align: start;
	cursor: pointer;

	&:hover {
		background: var(--background--hover);
	}

	@include focus.focus-visible-ring-offset;
}

.simulateText {
	display: flex;
	flex: 1;
	flex-direction: column;
	min-width: 0;
}

.simulateTitle {
	font-size: var(--font-size--xs);
	font-weight: var(--font-weight--medium);
}

.simulateHint {
	color: var(--text-color--subtle);
	font-size: var(--font-size--2xs);
}

.simulateArrow {
	flex-shrink: 0;
	color: var(--text-color--subtle);
}

.chips {
	display: flex;
	flex-wrap: wrap;
	gap: var(--spacing--2xs);
	padding-top: var(--spacing--md);
}

.chip {
	max-width: 100%;
	padding: var(--spacing--3xs) var(--spacing--xs);
	border: var(--border);
	border-radius: var(--radius--full);
	background: var(--background--surface);
	color: var(--text-color);
	font: inherit;
	font-size: var(--font-size--xs);
	line-height: var(--line-height--md);
	text-align: start;
	cursor: pointer;
	transition: background-color var(--duration--snappy) var(--easing--ease-out);

	&:hover {
		background: var(--background--hover);
	}

	&:active {
		background: var(--background--active);
	}

	@include focus.focus-visible-ring-offset;
}

@media (prefers-reduced-motion: reduce) {
	.hero > * {
		animation: none;
	}

	.chip {
		transition: none;
	}
}
</style>

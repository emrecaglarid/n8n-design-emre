<script setup lang="ts">
import { N8nButton, N8nIcon } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';
import { computed } from 'vue';

import type { PlayAllRun } from './playAllScenarios';

/**
 * Local design exploration: the outcome of one Play all chat. A status, a title,
 * the goal check's reason, and a way to fix the agent when the goal was not
 * reached. The done tile and the chat's result row both use it.
 */
const props = withDefaults(
	defineProps<{
		run: PlayAllRun;
		title: string;
		/** `icon` leads the row with a check or an x; `eyebrow` puts a coloured word above the title. */
		statusStyle?: 'icon' | 'eyebrow';
		canFix?: boolean;
		/** Cut the why to two lines. The chat's result row shows it in full. */
		clamp?: boolean;
	}>(),
	{ statusStyle: 'icon', canFix: false, clamp: true },
);

const emit = defineEmits<{ fix: [] }>();

const i18n = useI18n();

const reached = computed(() => props.run.verdict === 'achieved');
const failed = computed(() => props.run.status === 'failed');

const statusLabel = computed(() =>
	i18n.baseText(
		reached.value
			? 'agents.testRun.explore.playAll.goalReached'
			: 'agents.testRun.explore.playAll.goalNotReached',
	),
);

const why = computed(() =>
	failed.value
		? i18n.baseText('agents.testRun.explore.playAll.failed')
		: props.run.reason
			? `${props.run.reason}.`
			: '',
);
</script>

<template>
	<div
		:class="[$style.outcome, { [$style.withIcon]: statusStyle === 'icon' }]"
		:data-verdict="run.verdict"
		data-testid="agent-play-all-outcome"
	>
		<N8nIcon
			v-if="statusStyle === 'icon'"
			:icon="reached ? 'check' : 'x'"
			:size="16"
			:class="[$style.icon, reached ? $style.reached : $style.notReached]"
			role="img"
			:aria-label="statusLabel"
			data-testid="agent-play-all-status-icon"
		/>
		<div :class="$style.text">
			<span
				v-if="statusStyle === 'eyebrow'"
				:class="[$style.eyebrow, reached ? $style.reached : $style.notReached]"
				data-testid="agent-play-all-status-eyebrow"
			>
				{{
					i18n.baseText(
						reached
							? 'agents.testRun.explore.playAll.eyebrowReached'
							: 'agents.testRun.explore.playAll.eyebrowNotReached',
					)
				}}
			</span>
			<span :class="$style.title">{{ title }}</span>
			<span
				v-if="why"
				:class="[$style.why, { [$style.clamped]: clamp }]"
				:title="why"
				data-testid="agent-play-all-why"
			>
				{{ why }}
			</span>
			<N8nButton
				v-if="canFix && !reached"
				variant="solid"
				size="small"
				:label="i18n.baseText('agents.testRun.explore.playAll.fix')"
				:class="$style.fix"
				data-testid="agent-play-all-fix"
				data-attr="agent-play-all-fix"
				@click.stop="emit('fix')"
			/>
		</div>
	</div>
</template>

<style module lang="scss">
/* The status icon leads; the title, the why and the fix button share one text edge. */
.outcome {
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	align-items: start;
}

.withIcon {
	grid-template-columns: auto minmax(0, 1fr);
	column-gap: var(--spacing--2xs);
}

/* Optically on the title's first line. */
.icon {
	margin-block-start: var(--spacing--5xs);
}

.reached {
	color: var(--text-color--success);
}

.notReached {
	color: var(--text-color--danger);
}

.text {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: var(--spacing--4xs);
	min-width: 0;
}

.eyebrow {
	font-size: var(--font-size--2xs);
	font-weight: var(--font-weight--medium);
	line-height: var(--line-height--md);
}

.title {
	color: var(--text-color);
	font-size: var(--font-size--sm);
	font-weight: var(--font-weight--regular);
	line-height: var(--line-height--lg);
	text-wrap: pretty;
}

/* Body leading: the why often wraps to two lines. */
.why {
	color: var(--text-color--subtle);
	font-size: var(--font-size--sm);
	line-height: var(--line-height--xl);
	text-wrap: pretty;
}

/* Two lines at most on a tile; the chat's result row has the full reason. */
.clamped {
	display: -webkit-box;
	overflow: hidden;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
	line-clamp: 2;
}

/* The primary action, as in the results view, a step below the why. */
.fix {
	position: relative;
	z-index: 1;
	margin-block-start: var(--spacing--2xs);
}
</style>

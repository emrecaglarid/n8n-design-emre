<script setup lang="ts">
/**
 * The Improvements tab while no improvement is open. It has the layout of the
 * other agent tabs' empty states. Soft waves drift across the top to show that
 * checks run in the background.
 */
import { computed } from 'vue';
import type { AgentTwinReport } from '@n8n/api-types';
import { N8nHeading, N8nText } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';

const props = defineProps<{
	report: AgentTwinReport | null;
	checking: boolean;
}>();

const i18n = useI18n();

// Each path holds four whole periods across a 200-unit box. The box is twice
// as wide as the band and moves left by half its width, so the loop restarts
// on an identical frame.
const WAVE_WIDTH = 200;
const WAVE_PERIODS = 4;
const WAVE_MIDDLE = 12;

const wavePath = (amplitude: number) => {
	const half = WAVE_WIDTH / WAVE_PERIODS / 2;
	const segments = Array.from(
		{ length: WAVE_PERIODS * 2 - 1 },
		(_, i) => `T${half * (i + 2)} ${WAVE_MIDDLE}`,
	);
	return `M0 ${WAVE_MIDDLE} Q${half / 2} ${WAVE_MIDDLE - amplitude * 2} ${half} ${WAVE_MIDDLE} ${segments.join(' ')}`;
};

const waves = [
	{ id: 'front', path: wavePath(4) },
	{ id: 'middle', path: wavePath(3) },
	{ id: 'back', path: wavePath(2) },
];

const line = computed(() =>
	i18n.baseText(
		props.checking ? 'agents.builder.twin.empty.checking' : 'agents.builder.twin.empty.watching',
	),
);

const meta = computed(() => {
	const current = props.report;
	if (!current) return '';
	if (current.state === 'accepted') return i18n.baseText('agents.builder.twin.empty.accepted');
	if (current.status === 'nothing') {
		return i18n.baseText('agents.builder.twin.empty.nothing', {
			adjustToNumber: current.checkedConversations,
			interpolate: { count: String(current.checkedConversations) },
		});
	}
	return '';
});
</script>

<template>
	<div :class="$style.empty" data-testid="agent-twin-empty">
		<div
			:class="[$style.waves, { [$style.checking]: checking }]"
			aria-hidden="true"
			data-testid="agent-twin-empty-waves"
			:data-checking="checking ? '' : undefined"
		>
			<svg
				v-for="wave in waves"
				:key="wave.id"
				:class="[$style.wave, $style[wave.id]]"
				:viewBox="`0 0 ${WAVE_WIDTH} ${WAVE_MIDDLE * 2}`"
				preserveAspectRatio="none"
				data-testid="agent-twin-empty-wave"
			>
				<path :d="wave.path" />
			</svg>
		</div>

		<div :class="$style.text">
			<N8nHeading size="xlarge" align="center" color="text-dark" tag="h3" :class="$style.flush">
				{{ i18n.baseText('agents.builder.twin.empty.title') }}
			</N8nHeading>
			<N8nText
				tag="p"
				color="text-base"
				align="center"
				:class="$style.flush"
				aria-live="polite"
				data-testid="agent-twin-empty-line"
			>
				{{ line }}
			</N8nText>
			<N8nText
				v-if="meta"
				tag="p"
				size="small"
				color="text-base"
				align="center"
				:class="$style.flush"
				data-testid="agent-twin-empty-meta"
			>
				{{ meta }}
			</N8nText>
		</div>
	</div>
</template>

<style lang="scss" module>
// The layout of N8nEmptyState, which the other agent tabs use. That component
// takes only an icon, so the waves need this copy of its frame.
.empty {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: var(--spacing--md);
	padding: var(--spacing--3xl) var(--spacing--xl);
	border: calc(var(--border-width) * 2) dashed var(--color--foreground);
	border-radius: var(--radius--lg);
}

.text {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--2xs);
	max-width: 32rem;
	text-wrap: pretty;
}

.flush {
	margin: 0;
}

// Three thin lines drift left at different speeds, so their crests never line
// up the same way twice. Checking runs every line a bit faster.
.waves {
	--twin-wave-pace: 1;

	position: relative;
	width: 100%;
	max-width: 32rem;
	height: var(--spacing--2xl);
	overflow: hidden;
	// The brand colour: in this design system the primary colour is near black.
	color: var(--background--brand);
	// Fades both ends, so the lines come from nowhere and go nowhere.
	mask-image: linear-gradient(
		to right,
		transparent,
		currentColor 25%,
		currentColor 75%,
		transparent
	);
}

.checking {
	--twin-wave-pace: 0.55;
}

.wave {
	position: absolute;
	inset-block: 0;
	inset-inline-start: 0;
	width: 200%;
	height: 100%;
	fill: none;
	stroke: currentColor;
	stroke-width: calc(var(--border-width) * 1.5);
	stroke-linecap: round;
	animation: twin-wave-drift linear infinite;
	will-change: transform;

	path {
		vector-effect: non-scaling-stroke;
	}
}

.front {
	opacity: 0.7;
	animation-duration: calc(9s * var(--twin-wave-pace));
}

.middle {
	opacity: 0.4;
	animation-delay: -5s;
	animation-duration: calc(14s * var(--twin-wave-pace));
}

.back {
	opacity: 0.2;
	animation-delay: -11s;
	animation-duration: calc(21s * var(--twin-wave-pace));
}

@keyframes twin-wave-drift {
	from {
		transform: translateX(0);
	}
	to {
		transform: translateX(-50%);
	}
}

// A still frame: the same three lines, not moving.
@media (prefers-reduced-motion: reduce) {
	.wave {
		animation: none;
	}
}
</style>

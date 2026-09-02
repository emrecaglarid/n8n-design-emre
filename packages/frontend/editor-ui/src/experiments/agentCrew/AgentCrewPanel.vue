<script setup lang="ts">
import { computed, watch } from 'vue';

import { useAgentEvalsStore } from '@/features/agents/agentEvals.store';

import { useAgentCrewStore } from './agentCrew.store';
import TesterToolCallRow from './TesterToolCallRow.vue';

/**
 * AI Trust prototype: the Builder's side of the builder conversation, rendered
 * as chat above the composer. One voice — the Builder offers to try things with
 * the connected Tester, each Tester run shows as a tool call under its turn,
 * and a 👎 from the preview comes back as an applied instruction change.
 * Verdicts themselves live on the stage and in the Outputs tab, not here.
 */
const props = defineProps<{
	projectId: string;
	agentId: string;
	/** True while the Builder is still creating the agent */
	agentPending?: boolean;
}>();

const crew = useAgentCrewStore();
const evalsStore = useAgentEvalsStore();

// The Tester only takes its seat once the agent exists — there is nothing to
// try before that. When it seats right after a build we watched happen, the
// Builder offers things to try and the artifact lands on the Preview tab.
// Opening an already-built agent seats it quietly instead.
let sawBuildInProgress = false;
watch(
	() => [props.agentId, props.agentPending] as const,
	([agentId, pending]) => {
		if (pending) {
			sawBuildInProgress = true;
			return;
		}
		if (!agentId || pending !== false) return;
		if (crew.ensureTester(agentId) && sawBuildInProgress) {
			void crew.offerTester(props.projectId, agentId);
			evalsStore.requestEvalsFocus(agentId);
		}
	},
	{ immediate: true },
);

const suggestions = computed(() => crew.getSuggestions(props.agentId));
const loadingSuggestions = computed(() => crew.getLoadingSuggestions(props.agentId));
const feed = computed(() => crew.getFeed(props.agentId));
const probing = computed(() => crew.getTesterStatus(props.agentId) === 'probing');

// One suggestion at a time: trying something shouldn't feel like setting up a
// suite. The next one appears once this one has been tried.
const nextSuggestion = computed(() => suggestions.value[0] ?? null);

const visible = computed(() => feed.value.some((item) => item.kind !== 'verdict'));

function onSuggestionClick() {
	const suggestion = nextSuggestion.value;
	if (!suggestion || probing.value) return;
	crew.requestProbe(props.agentId, suggestion);
}

function truncate(text: string, max = 140): string {
	const trimmed = text.trim();
	return trimmed.length > max ? `${trimmed.slice(0, max).trimEnd()}…` : trimmed;
}
</script>

<template>
	<div v-if="visible" :class="$style.feed" data-testid="agent-crew-panel">
		<template v-for="item in feed" :key="item.id">
			<div v-if="item.kind === 'offer'" :class="$style.message">
				<span :class="$style.avatar">B</span>
				<span :class="$style.body">
					<span :class="$style.author">Builder</span>
					<span :class="$style.text"
						>I can also put this to the test using the connected Tester — try:</span
					>
					<span
						v-if="loadingSuggestions"
						:class="[$style.chip, $style.chipLoading]"
						aria-busy="true"
						>Thinking of things to try…</span
					>
					<button
						v-else-if="nextSuggestion"
						:class="$style.chip"
						:disabled="probing"
						data-testid="agent-crew-suggestion"
						@click="onSuggestionClick"
					>
						{{ truncate(nextSuggestion.input, 90) }}
					</button>
				</span>
			</div>

			<div v-else-if="item.kind === 'toolCall'" :class="$style.toolCall">
				<TesterToolCallRow :finding="item.finding" />
			</div>

			<div v-else-if="item.kind === 'proposal'" :class="$style.message">
				<span :class="$style.avatar">B</span>
				<span :class="$style.body">
					<span :class="$style.author">Builder</span>
					<span :class="$style.text">Got it. Here's the instruction change:</span>
					<span :class="$style.diffCard" data-testid="agent-crew-proposal">
						<span :class="$style.diffLabel">INSTRUCTIONS</span>
						<span :class="$style.diffAdded">+ {{ item.proposal.addedLine }}</span>
						<span v-if="item.proposal.status === 'applying'" :class="$style.diffStatus"
							>Applying…</span
						>
						<span
							v-else-if="item.proposal.status === 'replaying' || item.proposal.status === 'done'"
							:class="$style.diffStatus"
							>Applied — the replay is in the preview.</span
						>
						<span v-else-if="item.proposal.status === 'error'" :class="$style.diffStatus"
							>Couldn't apply — try again from the preview.</span
						>
					</span>
				</span>
			</div>
		</template>
	</div>
</template>

<style lang="scss" module>
// The Builder row: avatar + gap; tool calls indent under the gutter they form.
$avatar-size: 24px;
$avatar-gap: 8px;

.feed {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--2xs);
	width: 100%;
	margin-bottom: var(--spacing--2xs);
}

.message {
	display: flex;
	gap: $avatar-gap;
}

.avatar {
	flex-shrink: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	width: $avatar-size;
	height: $avatar-size;
	border-radius: 50%;
	background: var(--color--primary);
	color: #fff;
	font-size: 11px;
	font-weight: var(--font-weight--bold);
}

.body {
	display: flex;
	flex-direction: column;
	gap: 4px;
	min-width: 0;
	padding-top: 2px;
}

.author {
	font-size: var(--font-size--2xs);
	font-weight: var(--font-weight--bold);
	color: var(--color--primary);
}

/* Matches the builder thread's message text (N8nText size="large") */
.text {
	font-size: var(--font-size--md);
	color: var(--color--text);
	line-height: var(--line-height--xl);
	text-wrap: pretty;
	overflow-wrap: anywhere;
}

.toolCall {
	padding-left: $avatar-size + $avatar-gap;
	min-width: 0;
}

.chip {
	align-self: flex-start;
	max-width: 100%;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	background: var(--color--background--light-2);
	border: 1px solid var(--color--foreground);
	border-radius: 15px;
	padding: 5px 12px;
	font-size: var(--font-size--xs);
	color: var(--color--text);
	cursor: pointer;
	transition-property: scale, background-color;
	transition-duration: 100ms;

	&:hover:not(:disabled) {
		background: var(--color--background);
	}

	&:active:not(:disabled) {
		scale: 0.96;
	}

	&:disabled {
		opacity: 0.5;
		cursor: default;
	}
}

.chipLoading {
	color: var(--color--text--tint-1);
	border-style: dashed;
	cursor: default;
	animation: chip-pulse 1.4s ease-in-out infinite;
}

@keyframes chip-pulse {
	0%,
	100% {
		opacity: 0.55;
	}
	50% {
		opacity: 1;
	}
}

.diffCard {
	display: flex;
	flex-direction: column;
	gap: 5px;
	background: var(--color--background--light-2);
	border: 1px solid var(--color--foreground);
	border-radius: var(--radius--lg);
	padding: 8px 10px;
}

.diffLabel {
	font-size: 9px;
	font-weight: var(--font-weight--bold);
	letter-spacing: 0.06em;
	color: var(--color--text--tint-1);
}

.diffAdded {
	font-size: var(--font-size--xs);
	color: #1f7a4d;
	background: #e3f5e9;
	border-radius: 4px;
	padding: 4px 7px;
	line-height: 1.4;
	overflow-wrap: anywhere;
}

.diffStatus {
	font-size: var(--font-size--2xs);
	color: var(--color--text--tint-1);
}
</style>

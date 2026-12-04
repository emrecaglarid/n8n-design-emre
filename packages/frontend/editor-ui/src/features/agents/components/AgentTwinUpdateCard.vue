<script setup lang="ts">
/**
 * A compact tile for an open improvement, like an app update: what changed,
 * how much of the recent traffic it was tested on, and a way in or out. The
 * arrow badge on the avatar sets it apart from the plain avatar at the top of
 * the page.
 */
import { computed } from 'vue';
import type { AgentTwinDismissReason, AgentTwinReport } from '@n8n/api-types';
import {
	N8nButton,
	N8nDropdownMenu,
	N8nHeading,
	N8nIcon,
	N8nText,
	type DropdownMenuItemProps,
} from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';

import { injectAgentPersonalisation } from '../channels/agentPersonalisation';
import AgentPersonalisationIcon from './AgentPersonalisationIcon.vue';

const props = defineProps<{
	report: AgentTwinReport;
	agentName?: string;
	/** Dismiss is a write, so it follows the panel's permissions. */
	dismissDisabled?: boolean;
	dismissLoading?: boolean;
}>();

const emit = defineEmits<{
	view: [];
	dismiss: [reason: AgentTwinDismissReason];
}>();

// Only one improvement is open at a time today.
const READY_COUNT = 1;

const i18n = useI18n();
const personalisation = injectAgentPersonalisation();

const readyLine = computed(() =>
	i18n.baseText('agents.builder.twin.update.ready', {
		adjustToNumber: READY_COUNT,
		interpolate: {
			count: String(READY_COUNT),
			agentName: props.agentName || i18n.baseText('agents.builder.twin.update.fallbackName'),
		},
	}),
);

/** The replayed sessions as a share of the sessions read, never 0% and never over 100%. */
const testedPercent = computed(() => {
	const { rows, checkedConversations } = props.report;
	if (checkedConversations <= 0) return 100;
	const percent = Math.round((rows.length / checkedConversations) * 100);
	return Math.min(100, Math.max(1, percent));
});

const tested = computed(() =>
	i18n.baseText('agents.builder.twin.update.tested', {
		interpolate: { percent: String(testedPercent.value) },
	}),
);

const dismissItems = computed<Array<DropdownMenuItemProps<AgentTwinDismissReason>>>(() => [
	{ id: 'not_now', label: i18n.baseText('agents.builder.twin.dismiss.notNow') },
	{ id: 'not_a_problem', label: i18n.baseText('agents.builder.twin.dismiss.notAProblem') },
]);
</script>

<template>
	<div :class="$style.update">
		<N8nText tag="p" :class="$style.flush" data-testid="agent-twin-update-ready">
			{{ readyLine }}
		</N8nText>
		<article :class="$style.card" data-testid="agent-twin-update-card">
			<div :class="$style.main">
				<span :class="$style.avatar">
					<AgentPersonalisationIcon :personalisation="personalisation" :size="40" />
					<span :class="$style.badge" data-testid="agent-twin-update-badge">
						<N8nIcon icon="arrow-up" :size="10" :stroke-width="2.5" />
					</span>
				</span>
				<div :class="$style.group">
					<N8nHeading
						tag="h3"
						size="large"
						bold
						color="text-dark"
						:class="$style.title"
						data-testid="agent-twin-update-title"
					>
						{{ report.title }}
					</N8nHeading>
					<N8nText
						tag="p"
						color="text-base"
						:class="$style.summary"
						data-testid="agent-twin-summary"
					>
						{{ report.summary }}
					</N8nText>
				</div>
			</div>
			<hr :class="$style.divider" data-testid="agent-twin-update-divider" />
			<div :class="$style.footer">
				<N8nText
					tag="p"
					color="text-base"
					:class="$style.flush"
					data-testid="agent-twin-update-tested"
				>
					{{ tested }}
				</N8nText>
				<div :class="$style.actions">
					<N8nDropdownMenu
						:items="dismissItems"
						placement="bottom-end"
						:disabled="dismissDisabled"
						data-testid="agent-twin-update-dismiss-menu"
						@select="emit('dismiss', $event)"
					>
						<template #trigger>
							<N8nButton
								variant="ghost"
								size="small"
								:disabled="dismissDisabled"
								:loading="dismissLoading"
								data-testid="agent-twin-update-dismiss"
								data-attr="agent-twin-update-dismiss"
							>
								{{ i18n.baseText('agents.builder.twin.dismiss') }}
							</N8nButton>
						</template>
					</N8nDropdownMenu>
					<N8nButton
						variant="solid"
						size="small"
						data-testid="agent-twin-view"
						data-attr="agent-twin-view"
						@click="emit('view')"
					>
						{{ i18n.baseText('agents.builder.twin.update.view') }}
					</N8nButton>
				</div>
			</div>
		</article>
	</div>
</template>

<style lang="scss" module>
.update {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--xs);
	// Enters once, then stays still.
	animation: twin-card-in var(--duration--base) var(--easing--ease-out-quint) both;
}

.card {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--sm);
	padding: var(--spacing--lg);
	border: var(--border);
	border-radius: var(--radius--lg);
	background-color: var(--background--surface);
}

.main {
	display: flex;
	align-items: flex-start;
	gap: var(--spacing--sm);
}

.avatar {
	position: relative;
	display: inline-flex;
	flex-shrink: 0;
}

// Sits on the avatar's corner, with a ring of the card colour to cut it out.
.badge {
	position: absolute;
	inset-block-end: calc(var(--spacing--4xs) * -1);
	inset-inline-end: calc(var(--spacing--4xs) * -1);
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: var(--spacing--sm);
	height: var(--spacing--sm);
	border: var(--border-width) solid var(--background--surface);
	border-radius: var(--radius--full);
	background-color: var(--icon-color--success);
	color: var(--background--surface);
}

.group {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--4xs);
	min-width: 0;
}

.title {
	margin: 0;
	overflow-wrap: anywhere;
	text-wrap: balance;
}

.summary {
	margin: 0;
	text-wrap: pretty;
}

.divider {
	margin: 0;
	border: 0;
	border-top: var(--border-width) solid var(--border-color);
}

.footer {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: var(--spacing--2xs) var(--spacing--sm);
}

.flush {
	margin: 0;
}

.actions {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--spacing--2xs);
	margin-inline-start: auto;
}

@keyframes twin-card-in {
	from {
		opacity: 0;
		transform: translateY(var(--spacing--2xs));
	}
	to {
		opacity: 1;
		transform: translateY(0);
	}
}

@media (prefers-reduced-motion: reduce) {
	.update {
		animation: none;
	}
}
</style>

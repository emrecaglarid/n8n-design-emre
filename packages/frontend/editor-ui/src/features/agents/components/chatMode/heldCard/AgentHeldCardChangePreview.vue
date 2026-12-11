<script setup lang="ts">
import { useI18n } from '@n8n/i18n';
import { computed } from 'vue';

import AgentHeldCardSlackMessage from './AgentHeldCardSlackMessage.vue';
import AgentHeldCardTile from './AgentHeldCardTile.vue';
import type { HeldCardChange } from './heldCardChanges';

const props = defineProps<{
	change: HeldCardChange;
	/** The row above already shows the app icon. */
	hideSourceIcon?: boolean;
	/** The agent posts the message, so it shows under the agent's name. */
	agentName?: string;
	/** Why the change did not go through in the real app, if it was tried and failed. */
	applyError?: string;
}>();

const i18n = useI18n();

function channelLabel(channel: string): string {
	return channel.startsWith('#') || channel.length === 0 ? channel : `#${channel}`;
}

const source = computed(() => {
	const { change } = props;
	if (change.kind === 'email' && change.email) {
		return i18n.baseText('agents.testRun.explore.card.emailTo', {
			interpolate: { to: change.email.to.join(', ') },
		});
	}
	if (change.kind === 'message' && change.message) {
		const channel = channelLabel(change.message.channel);
		return change.message.inThread
			? i18n.baseText('agents.testRun.explore.card.thread', { interpolate: { channel } })
			: channel;
	}
	// A record's key is already the row's detail line, so the preview does not repeat it.
	if (change.kind === 'record' && change.record) return undefined;
	return change.app;
});

const isSend = computed(() => props.change.kind === 'email' || props.change.kind === 'message');
const applyError = computed(() => (props.change.appliedAt ? undefined : props.applyError));

const status = computed(() => {
	if (props.change.appliedAt) {
		return i18n.baseText(
			isSend.value ? 'agents.testRun.explore.card.sent' : 'agents.testRun.explore.card.saved',
		);
	}
	if (applyError.value) return i18n.baseText('agents.testRun.explore.card.failed');
	// Held: the card header ("4 actions on hold") already says it.
	return undefined;
});

/** The agent posts the message, so it shows under the agent's name. */
const senderName = computed(() => props.agentName || props.change.app);

const otherBody = computed(() => {
	const body = props.change.other?.body;
	if (body === undefined) return '';
	if (typeof body === 'string') return body;
	return JSON.stringify(body, null, 2) ?? '';
});
</script>

<template>
	<AgentHeldCardTile
		:node-type="change.nodeType"
		:source="source"
		:status="status"
		:hide-source-icon="hideSourceIcon"
		write
		:data-test-copy-preview="change.id"
		data-testid="agent-held-card-change-preview"
	>
		<template v-if="change.kind === 'email' && change.email">
			<span :class="$style.subject">{{ change.email.subject }}</span>
			<span v-if="change.email.cc?.length" :class="$style.meta">
				{{
					i18n.baseText('agents.testRun.explore.card.cc', {
						interpolate: { cc: change.email.cc.join(', ') },
					})
				}}
			</span>
			<span :class="$style.pre">{{ change.email.body }}</span>
		</template>

		<AgentHeldCardSlackMessage
			v-else-if="change.kind === 'message' && change.message"
			:sender-name="senderName"
			:text="change.message.text"
			:time="Date.now()"
			is-app
		/>

		<ul v-else-if="change.kind === 'record' && change.record" :class="$style.fields">
			<li v-for="field in change.record.fields" :key="field.name" :class="$style.field">
				<span :class="$style.meta">{{ field.name }}</span>
				<span :class="$style.values">
					<!-- The merged data has no value before the change: show only the new value. -->
					<template v-if="field.before !== undefined">
						<span :class="field.before === null ? $style.empty : $style.before">
							{{ field.before ?? i18n.baseText('agents.testRun.explore.card.empty') }}
						</span>
						<span :class="$style.meta" aria-hidden="true">→</span>
					</template>
					<span :class="field.after === null ? $style.empty : $style.after">
						{{ field.after ?? i18n.baseText('agents.testRun.explore.card.empty') }}
					</span>
				</span>
			</li>
		</ul>

		<template v-else-if="change.other">
			<span :class="$style.request">
				<span :class="$style.after">{{ change.other.method }}</span>
				<span :class="$style.url">{{ change.other.url }}</span>
			</span>
			<pre v-if="otherBody" :class="[$style.pre, $style.code]">{{ otherBody }}</pre>
		</template>

		<span v-else>{{ change.title }}</span>

		<span v-if="applyError" :class="$style.applyError" data-testid="agent-test-copy-apply-error">
			{{ applyError }}
		</span>
	</AgentHeldCardTile>
</template>

<style lang="scss" module>
.applyError {
	color: var(--text-color--subtle);
	font-size: var(--test-copy--font-size--meta);
	overflow-wrap: anywhere;
}

/* Preview text keeps the body weight; only field labels and meta lines are muted. */
.subject {
	font-weight: var(--font-weight--regular);
}

.meta {
	color: var(--text-color--subtler);
	font-size: var(--test-copy--font-size--meta);
}

.pre {
	margin: 0;
	white-space: pre-wrap;
	overflow-wrap: anywhere;
}

.code {
	font-family: var(--font-family--monospace, monospace);
	font-size: var(--test-copy--font-size--meta);
}

.sheetScroll {
	border: var(--border);
	border-radius: var(--radius--xs);
	overflow: hidden;
}

.sheet {
	width: 100%;
	border-collapse: collapse;

	/* Cells wrap between words only, so every value stays readable and short ones stay whole. */
	th,
	td {
		padding: var(--spacing--3xs) var(--spacing--xs);
		text-align: left;
		vertical-align: top;
		white-space: normal;
		overflow-wrap: break-word;
	}

	th {
		color: var(--text-color--subtle);
		font-size: var(--test-copy--font-size--meta);
		font-weight: var(--font-weight--bold);
		background-color: var(--background--subtle);
	}

	tr + tr td,
	tbody tr:first-child td {
		border-top: var(--border);
	}

	td + td,
	th + th {
		border-left: var(--border);
	}
}

.newRow td {
	background-color: var(--background--success, var(--background--subtle));
}

.fields {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--2xs);
	margin: 0;
	padding: 0;
	list-style: none;
}

.field {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--5xs);
}

.values {
	display: flex;
	flex-wrap: wrap;
	align-items: baseline;
	gap: var(--spacing--3xs);
}

.before {
	color: var(--text-color--subtler);
	text-decoration: line-through;
}

.empty {
	color: var(--text-color--subtler);
	font-style: italic;
}

.after {
	font-weight: var(--font-weight--regular);
}

.request {
	display: flex;
	gap: var(--spacing--2xs);
	overflow-wrap: anywhere;
}

.url {
	min-width: 0;
	color: var(--text-color--subtle);
}
</style>

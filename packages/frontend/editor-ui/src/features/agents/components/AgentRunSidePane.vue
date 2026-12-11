<script setup lang="ts">
/**
 * A stored session in the side test pane, in place of the test chat. Closing it brings the test
 * chat back as it was. The session shows read-only. GYM FAKE: a sample run has no stored session,
 * so the pane shows its sample transcript instead, as a list of steps.
 *
 * The Improve tab is the only place that opens it, so the pane floats: inset from the page edges,
 * with the radius and the shadow of the floating panels. Its content keeps the inner padding of
 * the test pane.
 */
import { N8nIcon, N8nIconButton, N8nText, type IconName } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';

import AgentSessionTimelinePanel from '@/features/agents/components/AgentSessionTimelinePanel.vue';
import type { SampleTranscriptLine } from '@/features/agents/utils/qualitySample';

defineProps<{
	projectId: string;
	agentId: string;
	threadId?: string;
	/** A sample run: its steps, in place of a stored session. */
	transcript?: SampleTranscriptLine[];
	title: string;
	agentName?: string;
}>();

const emit = defineEmits<{ close: [] }>();

const i18n = useI18n();

const ROLE_ICONS: Record<SampleTranscriptLine['role'], IconName> = {
	user: 'user',
	agent: 'bot',
	tool: 'wrench',
	check: 'flag',
};

const ROLE_KEYS = {
	user: 'agentQuality.runPane.role.user',
	agent: 'agentQuality.runPane.role.agent',
	tool: 'agentQuality.runPane.role.tool',
	check: 'agentQuality.runPane.role.check',
} as const;
</script>

<template>
	<div :class="$style.frame">
		<aside :class="$style.pane" :aria-label="title" data-test-id="agent-run-side-pane">
			<header :class="$style.header">
				<div :class="$style.heading">
					<N8nText tag="h3" step="sm" :bold="true" :class="$style.title">{{ title }}</N8nText>
					<N8nText step="2xs" color="text-light">{{
						i18n.baseText('agentQuality.runPane.readOnly')
					}}</N8nText>
				</div>
				<N8nIconButton
					icon="x"
					variant="ghost"
					size="small"
					:aria-label="i18n.baseText('agentQuality.runPane.close')"
					data-test-id="agent-run-side-pane-close"
					@click="emit('close')"
				/>
			</header>
			<div :class="$style.body">
				<ol
					v-if="transcript"
					:class="$style.transcript"
					:aria-label="title"
					data-test-id="agent-run-side-pane-transcript"
				>
					<li
						v-for="(line, index) in transcript"
						:key="index"
						:class="$style.line"
						:data-role="line.role"
					>
						<N8nIcon
							:icon="ROLE_ICONS[line.role]"
							size="small"
							:class="$style.lineIcon"
							aria-hidden="true"
						/>
						<span :class="$style.lineText">
							<N8nText step="2xs" color="text-light">{{
								i18n.baseText(ROLE_KEYS[line.role])
							}}</N8nText>
							<N8nText step="sm" color="text-dark">{{ line.text }}</N8nText>
						</span>
					</li>
				</ol>
				<AgentSessionTimelinePanel
					v-else-if="threadId"
					:key="threadId"
					:project-id="projectId"
					:agent-id="agentId"
					:thread-id="threadId"
					:agent-name="agentName"
				/>
			</div>
		</aside>
	</div>
</template>

<style module lang="scss">
// The space around the floating pane: top, end and bottom. Its start edge holds the resize handle.
.frame {
	display: flex;
	height: 100%;
	min-height: 0;
	padding-block: var(--spacing--xs);
	padding-inline-end: var(--spacing--xs);
}

.pane {
	display: flex;
	flex-direction: column;
	flex: 1;
	min-width: 0;
	min-height: 0;
	overflow: hidden;
	background: var(--background--surface);
	border: var(--border);
	border-radius: var(--radius--lg);
	box-shadow: var(--shadow--md);
}

.header {
	display: flex;
	align-items: flex-start;
	gap: var(--spacing--xs);
	padding: var(--spacing--sm) var(--spacing--sm) var(--spacing--xs);
	border-bottom: var(--border);
}

.heading {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--5xs);
	flex: 1;
	min-width: 0;
}

.title {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

// The same inner padding as the test pane, so the session does not touch the pane edges.
.body {
	position: relative;
	flex: 1;
	min-height: 0;
	padding-inline: var(--spacing--sm);
	overflow: hidden;
}

// A sample transcript: one step per line, the role over the text, in the order they happened.
.transcript {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--sm);
	height: 100%;
	margin: 0;
	padding: var(--spacing--sm) 0;
	overflow-y: auto;
	list-style: none;
}

.line {
	display: flex;
	align-items: flex-start;
	gap: var(--spacing--2xs);
}

.lineIcon {
	flex-shrink: 0;
	margin-top: var(--spacing--5xs);
	color: var(--text-color--subtle);
}

.lineText {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--5xs);
	min-width: 0;
	text-wrap: pretty;
}
</style>

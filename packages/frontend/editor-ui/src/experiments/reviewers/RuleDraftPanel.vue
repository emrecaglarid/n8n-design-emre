<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { N8nButton, N8nIcon, N8nInput } from '@n8n/design-system';

import type { RuleDraft } from './reviewers';
import { useReviewersStore } from './reviewers.store';

const props = defineProps<{ rule: RuleDraft; scopeKey: string }>();
const emit = defineEmits<{ close: []; 'open-run': [runId: string] }>();

const store = useReviewersStore();
const text = ref(props.rule.text);
const currentRule = computed(() => store.getDraftRule(props.rule.id) ?? props.rule);
const enabled = computed(() => currentRule.value.status === 'enabled');

watch(
	() => props.rule,
	(rule) => {
		text.value = rule.text;
	},
);

function discard() {
	store.discardRule(props.rule.id);
	emit('close');
}

function enable() {
	store.enableRule(props.scopeKey, props.rule.id);
}
</script>

<template>
	<aside :class="$style.panel" data-testid="rule-draft-panel">
		<header :class="$style.header">
			<h2 :class="$style.title">{{ enabled ? 'Rule · enabled' : 'New rule' }}</h2>
			<N8nButton icon-only variant="ghost" aria-label="Close" @click="emit('close')">
				<N8nIcon icon="x" size="small" />
			</N8nButton>
		</header>

		<div v-if="enabled" :class="$style.enabledBody">
			<p>
				Observing — flags outputs that ask for emoji reactions · covers 100% of test + live runs
			</p>
		</div>

		<template v-else>
			<div :class="$style.body">
				<N8nInput v-model="text" type="text" data-testid="rule-text" />
				<p :class="$style.muted">Checking the rule before it watches anything for real.</p>
				<p :class="$style.result">
					Ran against the last 30 runs, would have flagged {{ rule.wouldFlagTotal }}
				</p>
				<div :class="$style.runs">
					<div v-for="run in rule.wouldFlag" :key="run.runId" :class="$style.run">
						<span>{{ run.label }}</span>
						<button type="button" :class="$style.link" @click="emit('open-run', run.runId)">
							Open run ›
						</button>
					</div>
				</div>
				<span v-if="rule.wouldFlagTotal > rule.wouldFlag.length" :class="$style.more">
					+{{ rule.wouldFlagTotal - rule.wouldFlag.length }} more
				</span>
			</div>

			<footer :class="$style.footer">
				<N8nButton variant="outline" @click="discard">Discard</N8nButton>
				<N8nButton variant="solid" data-testid="enable-rule" @click="enable">
					Enable observation
				</N8nButton>
			</footer>
		</template>
	</aside>
</template>

<style lang="scss" module>
.panel {
	display: flex;
	width: 26rem;
	min-width: 26rem;
	height: 100%;
	flex-direction: column;
	background: var(--color--background--light-2);
	border-left: var(--border);
}

.header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: var(--spacing--md);
	border-bottom: var(--border);
}

.title {
	margin: 0;
	font-size: var(--font-size--lg);
	color: var(--color--text);
}

.body,
.enabledBody {
	display: flex;
	flex: 1;
	flex-direction: column;
	gap: var(--spacing--sm);
	padding: var(--spacing--md);
}

.enabledBody p,
.muted,
.result {
	margin: 0;
	font-size: var(--font-size--sm);
	line-height: var(--line-height--loose);
}

.muted {
	color: var(--color--text--tint-1);
}

.result {
	font-weight: var(--font-weight--bold);
	color: var(--color--text);
}

.runs {
	display: flex;
	flex-direction: column;
	border-top: var(--border);
}

.run {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: var(--spacing--xs) 0;
	border-bottom: var(--border);
	font-size: var(--font-size--2xs);
}

.link {
	padding: 0;
	border: none;
	background: transparent;
	color: var(--color--primary);
	cursor: pointer;
}

.more {
	font-size: var(--font-size--2xs);
	color: var(--color--text--tint-1);
}

.footer {
	display: flex;
	justify-content: flex-end;
	gap: var(--spacing--2xs);
	padding: var(--spacing--sm) var(--spacing--md);
	border-top: var(--border);
}
</style>

<script setup lang="ts">
import { N8nBadge, N8nIcon, N8nSwitch } from '@n8n/design-system';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

import { useDestinationsStore } from './destinations.store';
import LiveSwitchDialog from './LiveSwitchDialog.vue';
import {
	destinationLabel,
	type LiveChannelOption,
	type PreviewDestination,
	type TestChannelOption,
} from './surfaceDial';

const props = withDefaults(
	defineProps<{
		modelValue: PreviewDestination;
		/** Render for a dark backdrop (the preview stage) */
		dark?: boolean;
		nodeName?: string;
		/** The stage says "Preview only"; the workflow card says "Preview here" */
		previewLabel?: string;
	}>(),
	{ dark: false, nodeName: undefined, previewLabel: undefined },
);

const emit = defineEmits<{
	'update:modelValue': [value: PreviewDestination];
	'manage-reviewers': [];
}>();

const store = useDestinationsStore();
const open = ref(false);
const rootEl = ref<HTMLElement | null>(null);
const previewLabel = computed(() => props.previewLabel ?? destinationLabel({ kind: 'preview' }));
const triggerLabel = computed(() =>
	props.modelValue.kind === 'preview' ? previewLabel.value : destinationLabel(props.modelValue),
);

function close() {
	open.value = false;
}

function selectDestination(destination: PreviewDestination) {
	emit('update:modelValue', destination);
	if (props.nodeName) store.setDestination(props.nodeName, destination);
	close();
}

function selectTest(option: TestChannelOption) {
	selectDestination({
		kind: 'test',
		channel: option.channel,
		dm: option.dm,
		private: option.private,
	});
}

function requestLive(option: LiveChannelOption) {
	store.pendingLive = { nodeName: props.nodeName ?? '', channel: option.channel };
	close();
}

function manageReviewers() {
	emit('manage-reviewers');
	close();
}

function onDocumentClick(event: MouseEvent) {
	if (rootEl.value && event.target instanceof Node && !rootEl.value.contains(event.target)) close();
}

onMounted(() => document.addEventListener('mousedown', onDocumentClick));
onBeforeUnmount(() => document.removeEventListener('mousedown', onDocumentClick));
</script>

<template>
	<div ref="rootEl" :class="[$style.root, dark && $style.dark]">
		<button
			type="button"
			:class="$style.trigger"
			data-testid="destination-dropdown"
			:aria-expanded="open"
			@click="open = !open"
		>
			<span>{{ triggerLabel }}</span>
			<N8nBadge v-if="modelValue.kind === 'live'" theme="warning" size="xsmall" bold>
				LIVE
			</N8nBadge>
			<N8nIcon icon="chevron-down" size="xsmall" />
		</button>

		<div v-if="open" :class="$style.menu" role="menu">
			<button
				type="button"
				:class="$style.item"
				data-testid="destination-option-preview"
				role="menuitem"
				@click="selectDestination({ kind: 'preview' })"
			>
				<span>{{ previewLabel }}</span>
				<N8nIcon v-if="modelValue.kind === 'preview'" icon="check" size="small" />
			</button>

			<div :class="$style.sectionLabel">TEST DESTINATIONS</div>
			<button
				v-for="option in store.catalogue.test"
				:key="option.channel"
				type="button"
				:class="$style.item"
				:data-testid="`destination-channel-${option.channel}`"
				role="menuitem"
				@click="selectTest(option)"
			>
				<span>{{ option.dm ? '🔒 DM yourself' : `# ${option.channel}` }}</span>
				<span v-if="option.recommended" :class="$style.mutedTag">Recommended for testing</span>
				<N8nIcon
					v-else-if="modelValue.kind === 'test' && modelValue.channel === option.channel"
					icon="check"
					size="small"
				/>
			</button>

			<div :class="$style.feedbackRow">
				<label :class="$style.feedbackControl">
					<span>Ask recipients for feedback</span>
					<N8nSwitch v-model="store.askForFeedback" size="small" />
				</label>
				<p>Appends a feedback link to the message when sent to test destinations</p>
			</div>

			<div :class="$style.sectionLabel">LIVE</div>
			<button
				v-for="option in store.catalogue.live"
				:key="option.channel"
				type="button"
				:class="$style.item"
				data-testid="destination-option-live"
				role="menuitem"
				@click="requestLive(option)"
			>
				<span># {{ option.channel }}</span>
				<N8nIcon v-if="option.locked" icon="lock" size="small" :class="$style.mutedIcon" />
			</button>

			<div :class="$style.divider" />
			<button
				type="button"
				:class="$style.item"
				data-testid="destination-manage-reviewers"
				role="menuitem"
				@click="manageReviewers"
			>
				<span>Manage reviewers…</span>
				<N8nIcon icon="arrow-up-right" size="small" />
			</button>
		</div>

		<LiveSwitchDialog
			v-if="store.pendingLive?.nodeName === (nodeName ?? '')"
			:model-value="modelValue"
			@update:model-value="emit('update:modelValue', $event)"
		/>
	</div>
</template>

<style lang="scss" module>
.root {
	position: relative;
	display: inline-flex;
}

.trigger {
	display: inline-flex;
	align-items: center;
	gap: var(--spacing--3xs);
	padding: var(--spacing--3xs) var(--spacing--xs);
	border: var(--border);
	border-radius: var(--radius--md);
	background: var(--background--surface);
	color: var(--text-color);
	font-size: var(--font-size--3xs);
	font-weight: var(--font-weight--bold);
	cursor: pointer;
}

.dark .trigger {
	background: color-mix(in srgb, var(--background--surface) 10%, transparent);
	border-color: color-mix(in srgb, var(--background--surface) 20%, transparent);
	color: var(--text-color--inverse);
}

.menu {
	position: absolute;
	top: calc(100% + var(--spacing--3xs));
	left: 0;
	z-index: 30;
	display: flex;
	flex-direction: column;
	min-width: 21rem;
	padding: var(--spacing--4xs);
	background: var(--background--surface);
	border: var(--border);
	border-radius: var(--radius--lg);
	box-shadow: var(--shadow--md);
}

.item {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--spacing--xs);
	width: 100%;
	padding: var(--spacing--2xs) var(--spacing--xs);
	background: transparent;
	border: none;
	border-radius: var(--radius);
	color: var(--text-color);
	font-size: var(--font-size--3xs);
	text-align: left;
	cursor: pointer;

	&:hover {
		background: var(--background--hover);
	}
}

.sectionLabel {
	padding: var(--spacing--xs) var(--spacing--xs) var(--spacing--4xs);
	color: var(--text-color--subtler);
	font-size: var(--font-size--4xs);
	font-weight: var(--font-weight--bold);
	letter-spacing: var(--letter-spacing--wide);
}

.mutedTag,
.mutedIcon {
	color: var(--text-color--subtler);
}

.mutedTag {
	font-size: var(--font-size--4xs);
	font-weight: var(--font-weight--regular);
}

.feedbackRow {
	padding: var(--spacing--2xs) var(--spacing--xs) var(--spacing--xs);

	p {
		margin: var(--spacing--4xs) 0 0;
		max-width: 17rem;
		color: var(--text-color--subtler);
		font-size: var(--font-size--4xs);
		line-height: var(--line-height--sm);
	}
}

.feedbackControl {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--spacing--xs);
	color: var(--text-color);
	font-size: var(--font-size--3xs);
	cursor: pointer;
}

.divider {
	margin: var(--spacing--4xs) calc(var(--spacing--4xs) * -1);
	border-top: var(--border);
}
</style>

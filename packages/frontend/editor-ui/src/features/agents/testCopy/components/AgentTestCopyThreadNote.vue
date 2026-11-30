<script setup lang="ts">
import { N8nIcon, N8nPopover } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue';

import { useOptionalAgentTestCopyStore } from '../testCopy.store';

import AgentTestCopyAppIcon from './AgentTestCopyAppIcon.vue';
import AgentTestCopyOpenInChat from './AgentTestCopyOpenInChat.vue';

/**
 * The top of a test conversation. For a Slack session it opens like a channel
 * intro, sticks to the top of the pane when the thread scrolls, and shrinks to
 * the channel name. A plain test chat gets the compact line only. Either way the
 * title opens what this test is, and offers the agent without held actions: n8n Chat.
 */
const props = defineProps<{ label?: string; sessionId?: string }>();

const i18n = useI18n();
const store = useOptionalAgentTestCopyStore();

/** Actions of this session that were run for real. Stays once it shows. */
const sentCount = computed(
	() => store?.changes.filter((change) => Boolean(change.appliedAt)).length ?? 0,
);
const sentText = computed(() =>
	i18n.baseText('agents.testCopy.thread.sent', {
		adjustToNumber: sentCount.value,
		interpolate: { count: String(sentCount.value) },
	}),
);

const intro = useTemplateRef<HTMLElement>('intro');
/** The intro is stuck to the top of the scroll area. */
const stuck = ref(false);
const open = ref(false);

let scroller: HTMLElement | null = null;
let frame = 0;

function scrollParent(element: HTMLElement | null): HTMLElement | null {
	let node = element?.parentElement ?? null;
	while (node) {
		const overflowY = getComputedStyle(node).overflowY;
		if (overflowY === 'auto' || overflowY === 'scroll') return node;
		node = node.parentElement;
	}
	return null;
}

function measure() {
	frame = 0;
	const element = intro.value;
	if (!element || !scroller) return;
	// Stuck once the content scrolled under it. A plain test chat is always compact.
	stuck.value =
		!props.label ||
		(scroller.scrollTop > 0 &&
			element.getBoundingClientRect().top <= scroller.getBoundingClientRect().top + 1);
}

function onScroll() {
	if (!frame) frame = requestAnimationFrame(measure);
}

/** Held cards in the thread stick their header just under this one. */
let resizeObserver: ResizeObserver | null = null;

onMounted(() => {
	scroller = scrollParent(intro.value);
	if (intro.value && scroller && typeof ResizeObserver !== 'undefined') {
		const target = scroller;
		resizeObserver = new ResizeObserver(() => {
			const height = intro.value?.offsetHeight ?? 0;
			target.style.setProperty('--test-copy--note-height', `${height}px`);
		});
		resizeObserver.observe(intro.value);
	}
	scroller?.addEventListener('scroll', onScroll, { passive: true });
	measure();
});

onBeforeUnmount(() => {
	resizeObserver?.disconnect();
	scroller?.removeEventListener('scroll', onScroll);
	cancelAnimationFrame(frame);
});
</script>

<template>
	<div
		ref="intro"
		:class="[$style.intro, { [$style.stuck]: stuck, [$style.plain]: !label }]"
		data-testid="agent-test-copy-thread-note"
	>
		<!-- The whole title opens what this test is, and the way to use the agent without held actions. -->
		<N8nPopover
			v-model:open="open"
			side="bottom"
			align="start"
			width="320px"
			:enable-scrolling="false"
		>
			<template #trigger>
				<button
					type="button"
					:class="[$style.heading, { [$style.open]: open }]"
					:aria-label="i18n.baseText('agents.testCopy.thread.about')"
					data-testid="agent-test-copy-thread-trigger"
					data-attr="agent-test-copy-thread-trigger"
				>
					<AgentTestCopyAppIcon v-if="label" app-key="slack" :size="stuck ? 16 : 20" />
					<span :class="$style.channel">{{
						label ?? i18n.baseText('agents.testCopy.chat.title')
					}}</span>
					<!-- A Slack session says it is simulated in a tag; a plain test chat keeps the flask. -->
					<span v-if="label" :class="$style.simulated" data-testid="agent-test-copy-simulated-tag">
						<N8nIcon icon="flask-conical" :size="12" />
						{{ i18n.baseText('agents.testCopy.thread.simulated') }}
					</span>
					<N8nIcon v-else icon="flask-conical" :size="stuck ? 12 : 14" :class="$style.flask" />
					<N8nIcon icon="chevron-down" :size="12" :class="$style.chevron" />
				</button>
			</template>
			<template #content>
				<div :class="$style.popover" data-testid="agent-test-copy-thread-popover">
					<p :class="$style.popoverText">
						{{
							label
								? i18n.baseText('agents.testCopy.thread.popover', { interpolate: { label } })
								: i18n.baseText('agents.testCopy.chat.popover')
						}}
					</p>
					<p :class="$style.popoverText">
						{{ i18n.baseText('agents.testCopy.thread.popoverReal') }}
					</p>
					<AgentTestCopyOpenInChat />
				</div>
			</template>
		</N8nPopover>
		<p v-if="label && !stuck" :class="$style.text">
			{{ i18n.baseText('agents.testCopy.thread.note', { interpolate: { label } }) }}
		</p>
		<!-- After a real run the test is no longer free of effects: say so, and keep saying it. -->
		<p v-if="sentCount > 0" :class="$style.sent" data-testid="agent-test-copy-sent-note">
			<N8nIcon icon="check" :size="12" :class="$style.sentIcon" />
			{{ sentText }}
		</p>
	</div>
</template>

<style lang="scss" module>
.intro {
	position: sticky;
	top: 0;
	z-index: 1;
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: var(--spacing--3xs);
	padding-block: var(--spacing--sm) var(--spacing--md);
	/* A faint line closes the intro, like the top of a channel in Slack. */
	border-bottom: var(--border-width) solid var(--border-color--light, var(--border-color));
	color: var(--text-color);
}

/* The title is one button. At rest it has no outline and no arrow; both show on hover. */
.heading {
	display: inline-flex;
	align-items: center;
	gap: var(--spacing--2xs);
	margin-inline-start: calc(var(--spacing--2xs) * -1);
	padding: var(--spacing--4xs) var(--spacing--2xs);
	border: var(--border-width) solid transparent;
	border-radius: var(--radius--full);
	background: none;
	color: inherit;
	font: inherit;
	cursor: pointer;

	&:hover,
	&.open {
		border-color: var(--border-color);
	}

	&:hover .chevron,
	&.open .chevron,
	&:focus-visible .chevron {
		visibility: visible;
	}

	&:focus-visible {
		outline: var(--focus--border-width, 2px) solid var(--focus--border-color, currentColor);
	}
}

.flask {
	color: var(--text-color--subtle);
}

.simulated {
	display: inline-flex;
	align-items: center;
	gap: var(--spacing--4xs);
	padding: var(--spacing--5xs) var(--spacing--2xs);
	border-radius: var(--radius--full);
	background-color: var(--background--subtle);
	color: var(--text-color--subtle);
	font-size: var(--font-size--xs);
	font-weight: var(--font-weight--medium);
	line-height: var(--line-height--md);
}

/* Takes its space at rest, so the title does not shift when it shows. */
.chevron {
	visibility: hidden;
	margin-inline-start: calc(var(--spacing--4xs) * -1);
	color: var(--text-color--subtle);
}

/*
 * A plain test chat keeps the chat's top padding, so the header pulls itself up
 * into it and sticks flush under the toolbar, on a solid background.
 */
.plain {
	top: calc(var(--spacing--lg) * -1);
	margin-top: calc(var(--spacing--lg) * -1);
	background-color: var(--background--surface);
}

/* Stuck at the top: one compact line with the channel. */
.stuck {
	padding-block: var(--spacing--2xs) var(--spacing--xs);

	.channel {
		font-size: var(--font-size--sm);
		font-weight: var(--font-weight--bold);
	}
}

.channel {
	font-size: var(--font-size--lg);
	font-weight: var(--font-weight--bold);
	line-height: var(--line-height--md);
}

.text {
	margin: 0;
	font-size: var(--font-size--sm);
	line-height: var(--line-height--xl);
}

.sent {
	display: inline-flex;
	align-items: center;
	gap: var(--spacing--4xs);
	margin: 0;
	color: var(--text-color--subtle);
	font-size: var(--font-size--xs);
	line-height: var(--line-height--md);
}

.sentIcon {
	color: var(--text-color--success);
}

.popover {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: var(--spacing--xs);
	padding: var(--spacing--sm);
}

.popoverText {
	margin: 0;
	color: var(--text-color);
	font-size: var(--font-size--sm);
	line-height: var(--line-height--lg);
}
</style>

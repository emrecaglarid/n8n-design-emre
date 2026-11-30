<script setup lang="ts">
import { N8nIcon } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';

/**
 * One row of the held list: an icon, what the agent would do, and on the right
 * edge a chevron (with "Preview" on hover). The whole row opens its content.
 */
defineProps<{ label: string; open: boolean }>();
const emit = defineEmits<{ toggle: [] }>();

const i18n = useI18n();

/** Rows open and close together: the closing row shrinks while the opening one grows. */
const MOTION_MS = 180;
const MOTION = `height ${MOTION_MS}ms ease-out, opacity ${MOTION_MS}ms ease-out`;

function prefersReducedMotion(): boolean {
	return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/** Ends the step on transitionend, or after the duration when no event comes. */
function finishAfter(el: HTMLElement, done: () => void) {
	let finished = false;
	const finish = () => {
		if (finished) return;
		finished = true;
		el.removeEventListener('transitionend', finish);
		el.style.transition = '';
		el.style.height = '';
		el.style.opacity = '';
		el.style.overflow = '';
		done();
	};
	el.addEventListener('transitionend', finish);
	setTimeout(finish, MOTION_MS + 50);
}

function animate(element: Element, done: () => void, from: 'zero' | 'full') {
	if (!(element instanceof HTMLElement) || prefersReducedMotion()) {
		done();
		return;
	}
	const full = `${element.scrollHeight}px`;
	element.style.overflow = 'hidden';
	element.style.height = from === 'zero' ? '0px' : full;
	element.style.opacity = from === 'zero' ? '0' : '1';
	// Commit the start values before the transition starts.
	void element.offsetHeight;
	element.style.transition = MOTION;
	element.style.height = from === 'zero' ? full : '0px';
	element.style.opacity = from === 'zero' ? '1' : '0';
	finishAfter(element, done);
}

function onEnter(element: Element, done: () => void) {
	animate(element, done, 'zero');
}

function onLeave(element: Element, done: () => void) {
	animate(element, done, 'full');
}
</script>

<template>
	<div :class="$style.item" data-testid="agent-test-copy-held-row">
		<button
			type="button"
			:class="$style.row"
			:aria-expanded="open"
			data-attr="agent-test-copy-held-row"
			@click="emit('toggle')"
		>
			<span :class="$style.icon"><slot name="icon" /></span>
			<span :class="$style.label" :title="label">{{ label }}</span>
			<span :class="$style.affordance">
				<span :class="$style.preview">{{ i18n.baseText('agents.testCopy.held.preview') }}</span>
				<N8nIcon
					icon="chevron-down"
					:size="14"
					:class="[$style.chevron, { [$style.chevronOpen]: open }]"
				/>
			</span>
		</button>
		<Transition :css="false" @enter="onEnter" @leave="onLeave">
			<div v-if="open" :class="$style.content">
				<div :class="$style.contentInner">
					<slot />
				</div>
			</div>
		</Transition>
	</div>
</template>

<style lang="scss" module>
.item + .item {
	border-top: var(--border-width) solid var(--border-color--light, var(--border-color));
}

/* A plain line, not a button: no fill at rest, a faint one on hover. */
.row {
	display: flex;
	align-items: center;
	gap: var(--spacing--2xs);
	width: calc(100% + var(--spacing--2xs) * 2);
	min-width: 0;
	margin-inline: calc(var(--spacing--2xs) * -1);
	padding: var(--spacing--xs) var(--spacing--2xs);
	border: none;
	border-radius: var(--radius);
	background-color: transparent;
	color: var(--text-color);
	font: inherit;
	font-size: var(--font-size--sm);
	line-height: var(--line-height--md);
	text-align: left;
	cursor: pointer;
	transition: background-color 100ms var(--easing--ease-out);

	&:hover {
		background-color: var(--background--hover);
	}

	&:focus-visible {
		outline: var(--focus--border-width, 2px) solid var(--focus--border-color, currentColor);
		outline-offset: calc(var(--spacing--5xs) * -1);
	}

	&:hover .preview,
	&:focus-visible .preview {
		opacity: 1;
	}
}

.icon {
	display: inline-flex;
	flex-shrink: 0;
}

/* Takes all free width; an ellipsis only when the text really overflows. */
.label {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

/* Same right edge on every row. */
.affordance {
	display: inline-flex;
	align-items: center;
	gap: var(--spacing--4xs);
	flex-shrink: 0;
	color: var(--text-color--subtle);
	font-size: var(--font-size--xs);
}

.preview {
	opacity: 0;
	transition: opacity 100ms var(--easing--ease-out);
}

.chevron {
	transition: transform 180ms var(--easing--ease-out);
}

.chevronOpen {
	transform: rotate(180deg);
}

/* The padding sits inside, so the height animation runs from and to zero. */
.contentInner {
	padding-bottom: var(--spacing--sm);
}

@media (prefers-reduced-motion: reduce) {
	.row,
	.preview,
	.chevron {
		transition: none;
	}
}
</style>

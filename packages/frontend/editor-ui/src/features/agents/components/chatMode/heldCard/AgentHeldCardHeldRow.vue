<script setup lang="ts">
import { N8nIcon } from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';

/**
 * One row of the held list, laid out like a row of the prototype's confirm dialog:
 * the app icon, a title line and a detail line. On the right of the title line,
 * "Not sent" (it crossfades to "Preview" on hover and focus) and a chevron. The
 * whole row opens its content.
 * Ported from the test copy prototype (local design exploration, `st_held=card`).
 */
defineProps<{
	/** What happens, for example "Send email". */
	label: string;
	/** The target and detail, for example "jane@example.com, Your refund". */
	detail?: string;
	open: boolean;
	/** The row ran in the real app. */
	sent?: boolean;
}>();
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
	<div :class="[$style.item, { [$style.itemOpen]: open }]" data-testid="agent-held-card-row">
		<button
			type="button"
			:class="$style.row"
			:aria-expanded="open"
			data-attr="agent-held-card-row"
			@click="emit('toggle')"
		>
			<span :class="$style.icon"><slot name="icon" /></span>
			<span :class="$style.itemText">
				<span :class="$style.label">{{ label }}</span>
				<span v-if="detail" :class="$style.detail">{{ detail }}</span>
			</span>
			<span :class="$style.affordance">
				<span :class="$style.status">
					<span
						:class="$style.notSent"
						:data-testid="sent ? 'agent-held-card-row-sent' : 'agent-held-card-row-not-sent'"
						>{{
							i18n.baseText(
								sent ? 'agents.testRun.explore.card.sent' : 'agents.testRun.explore.notSent',
							)
						}}</span
					>
					<span :class="$style.preview" aria-hidden="true">{{
						i18n.baseText('agents.testRun.explore.card.preview')
					}}</span>
				</span>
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
/*
 * The divider is a straight hairline of its own, not a top border: a border
 * would bend with the row's radius and show as a curved outline.
 */
.item + .item::before {
	content: '';
	position: absolute;
	inset-inline: 0;
	top: 0;
	border-top: var(--border-width) solid var(--border-color);
	pointer-events: none;
}

/*
 * An open row is one block: hovering its header fills the header and the body
 * together, as one full-width band. The header's own fill steps aside.
 */
.item {
	position: relative;
	transition: background-color 100ms var(--easing--ease-out);
}

.itemOpen:has(> .row:hover) {
	background-color: var(--background--hover);

	> .row:hover {
		background-color: transparent;
	}
}

/*
 * A plain line, not a button: no fill at rest, a faint one on hover. In the
 * card, the fill is a square full-width band, like the dividers and the open
 * body. The row's own padding keeps the icon on the header's edge.
 */
.row {
	--held-row--inset: var(--test-copy--card-inset, var(--spacing--2xs));
	--held-row--icon: var(--spacing--sm);
	--held-row--gap: var(--spacing--xs);

	display: flex;
	align-items: flex-start;
	gap: var(--held-row--gap);
	width: 100%;
	min-width: 0;
	padding: var(--spacing--xs) var(--held-row--inset);
	border: none;
	border-radius: 0;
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

	&:hover .notSent,
	&:focus-visible .notSent {
		opacity: 0;
	}
}

.icon {
	display: inline-flex;
	flex-shrink: 0;
	/* Lines up with the title line. */
	margin-top: var(--spacing--5xs);
}

/* Takes all free width. The title keeps to one line; the detail wraps to two at most. */
.itemText {
	display: flex;
	flex: 1;
	flex-direction: column;
	gap: var(--spacing--5xs);
	min-width: 0;
}

.label {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	color: var(--text-color);
	font-size: var(--font-size--sm);
	font-weight: var(--font-weight--medium);
	line-height: var(--line-height--md);
}

.detail {
	display: -webkit-box;
	overflow: hidden;
	color: var(--text-color--subtle);
	font-size: var(--font-size--xs);
	line-height: var(--line-height--md);
	overflow-wrap: anywhere;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
	line-clamp: 2;
}

/* Same right edge on every row, on the title line. */
.affordance {
	display: inline-flex;
	align-self: flex-start;
	align-items: center;
	height: calc(var(--font-size--sm) * var(--line-height--md));
	gap: var(--spacing--4xs);
	flex-shrink: 0;
	color: var(--text-color--subtle);
	font-size: var(--font-size--xs);
}

/* "Not sent" and "Preview" share one cell and crossfade. */
.status {
	display: inline-grid;
	justify-items: end;

	> * {
		grid-area: 1 / 1;
	}
}

.notSent {
	color: var(--text-color--subtler);
	transition: opacity 120ms var(--easing--ease-out);
}

.preview {
	opacity: 0;
	transition: opacity 120ms var(--easing--ease-out);
}

.chevron {
	transition: transform 180ms var(--easing--ease-out);
}

.chevronOpen {
	transform: rotate(180deg);
}

/*
 * The open body reads as one block with its header: its text starts on the
 * row title's edge, and its bottom space matches a row's, so the rhythm stays
 * even. The header's own bottom padding is the gap between them. The padding
 * sits inside, so the height animation runs from and to zero.
 */
.contentInner {
	padding-block: 0 var(--spacing--xs);
	padding-inline: calc(
			var(--test-copy--card-inset, var(--spacing--2xs)) + var(--spacing--sm) + var(--spacing--xs)
		)
		var(--test-copy--card-inset, var(--spacing--2xs));
}

@media (prefers-reduced-motion: reduce) {
	.item,
	.row,
	.notSent,
	.preview,
	.chevron {
		transition: none;
	}
}
</style>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { N8nIcon, N8nIconButton, N8nTabs } from '@n8n/design-system';

import { useVariantsStore } from '@/experiments/variants/variants.store';

import EditableOutputStack from './EditableOutputStack.vue';
import LadderCard from './LadderCard.vue';
import TraceCardProvenance from './TraceCardProvenance.vue';
import TraceCardRanked from './TraceCardRanked.vue';
import {
	FINDING_SOURCES,
	createFinding,
	scopeLabel,
	type Finding,
	type FindingCause,
	type FindingScope,
} from './findings';
import { DEFAULT_REASON_CHIPS } from './rewrites';
import {
	DEFAULT_VERDICT_PANEL_TITLE,
	SAVED_VERDICT_PANEL_TITLE,
	type ProvenanceHighlight,
	type ProvenanceTrace,
	type ReasonChip,
	type VerdictPanelEmits,
	type VerdictPanelProps,
} from './verdictPanel.types';
import type { OutputVerdict } from '@/experiments/simulatedOutputPreview/simulatedOutputPreview.store';

/**
 * AI Trust prototype: what happens after a thumbs down, docked beside the thing
 * that produced the output rather than over it.
 *
 * The output opens editable in place (Model A'), chips are accelerators, the
 * selection is the scope, and one Save commits one verdict with N findings.
 * Everything host-specific arrives through props — this file imports no
 * workflow or agent store, only the variants store.
 */
const props = withDefaults(defineProps<VerdictPanelProps>(), {
	theme: 'light',
	title: undefined,
	chips: undefined,
	notePlaceholder: undefined,
	provenance: undefined,
	ladder: undefined,
});

const emit = defineEmits<VerdictPanelEmits>();

const variants = useVariantsStore();

const active = computed(
	() => props.outputs.find((output) => output.id === props.activeId) ?? props.outputs[0],
);
const tabOptions = computed(() =>
	props.outputs.map((output) => ({ value: output.id, label: output.title })),
);
const chips = computed<ReasonChip[]>(() => props.chips ?? DEFAULT_REASON_CHIPS);
const isSaved = computed(() => props.phase === 'saved');
const headline = computed(() =>
	isSaved.value ? SAVED_VERDICT_PANEL_TITLE : (props.title ?? DEFAULT_VERDICT_PANEL_TITLE),
);

/** Scoping only exists when the annotation direction is on */
const canScope = computed(() => variants.annotation === 'on');

// ── The output itself, editable ──────────────────────────────────────────────
const originalText = computed(() => active.value?.text ?? '');
const outputText = ref(originalText.value);
const stack = ref<InstanceType<typeof EditableOutputStack> | null>(null);
const wasEdited = computed(() => outputText.value.trim() !== originalText.value.trim());

// ── Scope: whatever is selected in the output, else the whole thing ──────────
const scope = ref<FindingScope>({ kind: 'whole' });
const trace = ref<ProvenanceTrace | null>(null);
/** Ranked mode: the candidate the user confirmed, if any */
const confirmedCandidate = ref<{ nodeName: string; fieldName?: string } | null>(null);

function onSelect(span: string) {
	scope.value = { kind: 'span', text: span };
	traceScope();
}

function clearScope() {
	scope.value = { kind: 'whole' };
	setTrace(null);
	stack.value?.clearSelection();
}

function traceScope() {
	if (!props.provenance || variants.localization === 'off' || scope.value.kind !== 'span') {
		setTrace(null);
		return;
	}
	if (!active.value) return;
	setTrace(props.provenance.trace(scope.value.text, active.value.anchor));
}

/** Every trace change is mirrored on the host, so the canvas points where the card does. */
function setTrace(next: ProvenanceTrace | null) {
	trace.value = next;
	confirmedCandidate.value = null;
	props.provenance?.onHighlight?.(highlightsFor(next));
}

function highlightsFor(next: ProvenanceTrace | null): ProvenanceHighlight[] | null {
	if (!next) return null;
	if (next.result.kind === 'passed-through') {
		const nodeName = next.field?.nodeName ?? next.result.nodeName;
		return [{ nodeName, label: next.field?.fieldName ?? 'traced', certain: true }];
	}
	if (next.result.kind === 'candidates' && next.candidates?.length) {
		return next.candidates.map((candidate, index) => ({
			nodeName: candidate.nodeName,
			label: String(index + 1),
			rank: index + 1,
			certain: false,
		}));
	}
	return null;
}

const traceCard = computed(() => {
	if (!trace.value || scope.value.kind !== 'span') return null;
	if (variants.localization === 'provenance') return TraceCardProvenance;
	if (variants.localization === 'ranked') return TraceCardRanked;
	return null;
});

function onConfirmCandidate(candidate: { nodeName: string; fieldName?: string }) {
	confirmedCandidate.value = candidate;
}

/**
 * Traced answers are facts; a ranked list is a guess. Without a provenance host
 * there is no cause step at all and the model is the only thing that could have
 * written the text.
 */
function findingCause(): FindingCause {
	if (!props.provenance) return { kind: 'model', certain: true };
	const current = trace.value;
	if (!current) return { kind: 'unclear', certain: false };
	switch (current.result.kind) {
		case 'passed-through':
			return {
				kind: 'node',
				nodeName: current.field?.nodeName ?? current.result.nodeName,
				fieldName: current.field?.fieldName,
				certain: true,
			};
		case 'generated':
			return { kind: 'model', certain: true };
		case 'candidates': {
			const picked = confirmedCandidate.value ?? current.candidates?.[0];
			return picked
				? { kind: 'node', nodeName: picked.nodeName, fieldName: picked.fieldName, certain: false }
				: { kind: 'unclear', certain: false };
		}
		case 'unknown':
			return { kind: 'unclear', certain: false };
	}
}

// ── The composer: chips, note, committed notes ───────────────────────────────
const selectedChip = ref<string | null>(null);
const chipsTapped = ref<string[]>([]);
/** Set while the output on screen came from a chip rather than the run */
const rewriteHappened = ref(false);
const noteText = ref('');
/** Typed into the trace card's "How can this be improved?" */
const traceNote = ref('');
const findings = ref<Finding[]>([]);

function onChipClick(chip: ReasonChip) {
	if (selectedChip.value === chip.label) {
		selectedChip.value = null;
		if (chip.rewrite) revert();
		return;
	}
	selectedChip.value = chip.label;
	chipsTapped.value = [...chipsTapped.value, chip.label];
	if (!chip.rewrite) return;
	const rewritten = chip.rewrite(originalText.value);
	// A rewrite that changes nothing is not a suggestion.
	if (rewritten.trim() === originalText.value.trim()) return;
	outputText.value = rewritten;
	rewriteHappened.value = true;
	clearScope();
}

function revert() {
	outputText.value = originalText.value;
	rewriteHappened.value = false;
	clearScope();
}

const placeholder = computed(() => {
	if (isSaved.value) return 'Anything else? (Optional)';
	if (props.notePlaceholder) return props.notePlaceholder;
	return rewriteHappened.value
		? 'Anything to add? (Optional)'
		: 'Add comments on the output (Optional)';
});

const composerHasContent = computed(
	() =>
		selectedChip.value !== null ||
		noteText.value.trim().length > 0 ||
		traceNote.value.trim().length > 0,
);

function buildFinding(): Finding | null {
	if (!composerHasContent.value && scope.value.kind === 'whole') return null;
	const reason = [selectedChip.value, traceNote.value.trim(), noteText.value.trim()]
		.filter(Boolean)
		.join(' — ');
	return createFinding({
		source: FINDING_SOURCES.human,
		scope: scope.value,
		body: { reason },
		output: originalText.value,
		request: active.value?.anchor.kind === 'turn' ? active.value.anchor.request : undefined,
		cause: findingCause(),
	});
}

/** Commit the composer and start a fresh one, for a second note on the same output. */
function onAddAnother() {
	if (isSaved.value && active.value) {
		emit('add-note', active.value.id);
		return;
	}
	const finding = buildFinding();
	if (!finding) return;
	findings.value = [...findings.value, finding];
	selectedChip.value = null;
	noteText.value = '';
	traceNote.value = '';
	clearScope();
}

function removeFinding(id: string) {
	findings.value = findings.value.filter((finding) => finding.id !== id);
}

/**
 * How wrong it was, derived rather than asked: notes that all point at parts
 * of the output describe issues in it, while a note about the whole thing (or
 * a rewrite with nothing pointed at) rejects it.
 */
const derivedVerdict = computed<OutputVerdict>(() => {
	const scopes = findings.value.map((finding) => finding.scope.kind);
	if (composerHasContent.value || scope.value.kind !== 'whole') scopes.push(scope.value.kind);
	if (scopes.length === 0) return 'not-right';
	return scopes.every((kind) => kind !== 'whole') ? 'mostly-fine' : 'not-right';
});

const derivedVerdictText = computed(() =>
	derivedVerdict.value === 'mostly-fine'
		? 'Saved as: an issue in an otherwise fine output.'
		: 'Saved as: this output was not right.',
);

// A bare thumbs down with nothing attached teaches nothing — but an edited
// output, a tapped chip or a pointed-at span is itself a signal.
const canSave = computed(
	() =>
		composerHasContent.value ||
		findings.value.length > 0 ||
		wasEdited.value ||
		scope.value.kind !== 'whole',
);

function onSave() {
	if (!canSave.value || !active.value) return;
	const pending = buildFinding();
	const all = pending ? [...findings.value, pending] : [...findings.value];
	const correction = wasEdited.value ? outputText.value.trim() : undefined;
	if (correction && all.length === 0) {
		all.push(
			createFinding({
				source: FINDING_SOURCES.human,
				body: { reason: '', replacement: correction },
				output: originalText.value,
				cause: findingCause(),
			}),
		);
	} else if (correction && all.length > 0) {
		all[all.length - 1].body.replacement = correction;
	}
	const reason = all
		.map((finding) => finding.body.reason)
		.filter(Boolean)
		.join(' · ');
	props.provenance?.onHighlight?.(null);
	emit('save', {
		outputId: active.value.id,
		verdict: derivedVerdict.value,
		reason: reason || 'Corrected the output',
		correction,
		findings: all,
		chipsTapped: chipsTapped.value,
	});
}

function onCancel() {
	props.provenance?.onHighlight?.(null);
	emit('cancel');
}

function onFixNode(nodeName: string) {
	emit('fix-node', nodeName);
}

/** Switching tabs judges a different output; the composer starts over. */
watch(
	() => active.value?.id,
	() => {
		outputText.value = originalText.value;
		selectedChip.value = null;
		chipsTapped.value = [];
		rewriteHappened.value = false;
		noteText.value = '';
		traceNote.value = '';
		findings.value = [];
		clearScope();
	},
);

/** The annotation axis flipping off mid-edit drops any span scope. */
watch(canScope, (on) => {
	if (!on) clearScope();
});
</script>

<template>
	<div :class="[$style.panel, theme === 'dark' && $style.dark]" data-test-id="verdict-panel">
		<div :class="$style.header">
			<N8nTabs
				:model-value="activeId"
				:options="tabOptions"
				variant="modern"
				size="small"
				:class="$style.tabs"
				@update:model-value="emit('update:activeId', String($event))"
			/>
			<N8nIconButton
				icon="x"
				variant="ghost"
				size="small"
				aria-label="Close"
				data-test-id="verdict-panel-close"
				@click="onCancel"
			/>
		</div>

		<div :class="$style.card">
			<div :class="$style.headline" data-test-id="verdict-panel-title">
				<N8nIcon v-if="isSaved" icon="check" size="small" :class="$style.savedIcon" />
				{{ headline }}
			</div>

			<div v-if="active" :class="$style.body">
				<EditableOutputStack
					ref="stack"
					v-model:text="outputText"
					:original="originalText"
					:meta="active.meta"
					:kind="active.kind"
					:can-scope="canScope && !isSaved"
					:readonly="isSaved"
					@select="onSelect"
					@revert="revert"
				/>

				<template v-if="!isSaved">
					<div v-if="findings.length > 0" :class="$style.noteList">
						<div
							v-for="finding in findings"
							:key="finding.id"
							:class="$style.noteRow"
							data-test-id="verdict-panel-note"
						>
							<span :class="$style.noteScope">{{ scopeLabel(finding.scope) }}</span>
							<span :class="$style.noteReason">{{ finding.body.reason }}</span>
							<button :class="$style.noteRemove" @click="removeFinding(finding.id)">
								<N8nIcon icon="x" size="small" />
							</button>
						</div>
					</div>

					<div v-if="canScope" :class="$style.scopeLine" data-test-id="verdict-panel-scope">
						<span :class="$style.scopeText">{{ scopeLabel(scope) }}</span>
						<button
							v-if="scope.kind !== 'whole'"
							:class="$style.scopeClear"
							data-test-id="verdict-panel-scope-clear"
							@click="clearScope"
						>
							<N8nIcon icon="x" size="small" />
						</button>
					</div>

					<component
						:is="traceCard"
						v-if="traceCard && trace && scope.kind === 'span'"
						:trace="trace"
						:span="scope.text"
						@fix-node="onFixNode"
						@save-only="onSave"
						@note="traceNote = $event"
						@confirm="onConfirmCandidate"
					/>

					<div :class="$style.chipRow">
						<button
							v-for="chip in chips"
							:key="chip.label"
							:class="[$style.chip, selectedChip === chip.label && $style.chipSelected]"
							:data-test-id="`verdict-panel-chip-${chip.label}`"
							@click="onChipClick(chip)"
						>
							{{ chip.label }}
							<span v-if="chip.rewrite" :class="$style.chipSteers">↻</span>
						</button>
					</div>
				</template>

				<LadderCard
					v-if="isSaved && ladder"
					:ladder="ladder"
					@try-on-past-runs="emit('try-on-past-runs', active.id)"
				/>

				<textarea
					v-model="noteText"
					:class="$style.input"
					rows="2"
					:placeholder="placeholder"
					data-test-id="verdict-panel-note-input"
				/>

				<button
					v-if="composerHasContent || isSaved"
					:class="$style.addAnother"
					data-test-id="verdict-panel-add-another"
					@click="onAddAnother"
				>
					+ Add another note
				</button>
			</div>

			<div :class="$style.footer">
				<span
					v-if="canSave && !isSaved"
					:class="$style.derivedVerdict"
					data-test-id="verdict-panel-derived"
					>{{ derivedVerdictText }}</span
				>
				<template v-if="isSaved">
					<button :class="$style.saveButton" data-test-id="verdict-panel-done" @click="onCancel">
						Done
					</button>
				</template>
				<template v-else>
					<button :class="$style.cancelButton" @click="onCancel">Cancel</button>
					<button
						:class="$style.saveButton"
						:disabled="!canSave"
						data-test-id="verdict-panel-save"
						@click="onSave"
					>
						Save
					</button>
				</template>
			</div>
		</div>
	</div>
</template>

<style lang="scss" module>
/* The host paints the frame; the card inside stays white in both themes (F-G.2) */
.panel {
	--verdict-panel--bg: var(--color--background--light-2, var(--color--background));
	--verdict-panel--fg: var(--color--text);
	--verdict-panel--border: var(--color--foreground);

	display: flex;
	flex-direction: column;
	height: 100%;
	min-height: 0;
	background: var(--verdict-panel--bg);
	color: var(--verdict-panel--fg);
}

.dark {
	--verdict-panel--bg: transparent;
	--verdict-panel--fg: rgba(255, 255, 255, 0.92);
	--verdict-panel--border: rgba(255, 255, 255, 0.18);
}

.header {
	display: flex;
	align-items: center;
	gap: var(--spacing--2xs);
	padding: var(--spacing--2xs) var(--spacing--xs) 0;
	border-bottom: 1px solid var(--verdict-panel--border);
}

.tabs {
	flex-grow: 1;
	min-width: 0;
}

.card {
	display: flex;
	flex-direction: column;
	flex-grow: 1;
	min-height: 0;
	margin: var(--spacing--xs);
	background: var(--color--background--light-3, #fff);
	border: var(--border);
	border-radius: var(--radius--lg);
	overflow: hidden;
}

.headline {
	display: flex;
	align-items: center;
	gap: var(--spacing--3xs);
	padding: var(--spacing--xs) var(--spacing--sm) 0;
	font-size: var(--font-size--sm);
	font-weight: var(--font-weight--bold);
	color: var(--color--text);
	text-wrap: pretty;
}

.savedIcon {
	color: var(--color--success);
}

.body {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--2xs);
	padding: var(--spacing--sm);
	overflow-y: auto;
	flex-grow: 1;
}

/* A chip that rewrites, rather than only labelling */
.chipSteers {
	margin-left: 4px;
	font-size: 10px;
	opacity: 0.55;
}

/* The scope line: the only thing that says what a note is about */
.scopeLine {
	display: flex;
	align-items: center;
	gap: var(--spacing--3xs);
	min-height: 24px;
}

.scopeText {
	font-size: var(--font-size--2xs);
	font-weight: var(--font-weight--bold);
	color: var(--color--text);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.scopeClear {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 20px;
	height: 20px;
	flex-shrink: 0;
	background: transparent;
	border: none;
	border-radius: var(--radius);
	color: var(--color--text--tint-1);
	cursor: pointer;

	&:hover {
		background: var(--color--background);
		color: var(--color--text);
	}
}

/* Notes already committed on this output */
.noteList {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--4xs);
}

.noteRow {
	display: flex;
	align-items: baseline;
	gap: var(--spacing--2xs);
	padding: var(--spacing--3xs) var(--spacing--2xs);
	border-radius: var(--radius);
	background: var(--color--background);
}

.noteScope {
	flex-shrink: 0;
	max-width: 40%;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	font-size: var(--font-size--2xs);
	font-weight: var(--font-weight--bold);
	color: var(--color--text);
}

.noteReason {
	flex-grow: 1;
	font-size: var(--font-size--2xs);
	color: var(--color--text--tint-1);
	text-wrap: pretty;
}

.noteRemove {
	flex-shrink: 0;
	background: transparent;
	border: none;
	padding: 0;
	color: var(--color--text--tint-1);
	cursor: pointer;

	&:hover {
		color: var(--color--text);
	}
}

.addAnother {
	align-self: flex-start;
	background: transparent;
	border: none;
	padding: 0;
	font-size: var(--font-size--2xs);
	color: var(--color--text--tint-1);
	cursor: pointer;

	&:hover {
		color: var(--color--text);
	}
}

/* What the notes add up to, stated rather than asked */
.derivedVerdict {
	margin-right: auto;
	font-size: var(--font-size--3xs);
	color: var(--color--text--tint-1);
}

.chipRow {
	display: flex;
	flex-wrap: wrap;
	gap: var(--spacing--3xs);
}

.chip {
	background: var(--color--background--light-3, #fff);
	border: 1px solid var(--color--foreground);
	border-radius: 15px;
	padding: 5px 12px;
	font-size: var(--font-size--2xs);
	color: var(--color--text);
	cursor: pointer;
	transition-property: scale, border-color, background-color;
	transition-duration: 100ms;

	&:hover {
		border-color: var(--color--text--tint-1);
	}

	&:active {
		scale: 0.96;
	}
}

.chipSelected {
	border-color: var(--color--primary);
	background: var(--color--primary--tint-4, #fdefe9);
	color: var(--color--primary);
	font-weight: var(--font-weight--bold);
}

.input {
	border: 1px solid var(--color--foreground);
	border-radius: var(--radius);
	font-family: var(--font-family);
	font-size: var(--font-size--xs);
	color: var(--color--text);
	padding: var(--spacing--2xs);
	resize: vertical;
	line-height: 1.5;

	&::placeholder {
		color: var(--color--text--tint-1);
	}
}

.footer {
	display: flex;
	align-items: center;
	justify-content: flex-end;
	gap: var(--spacing--2xs);
	padding: var(--spacing--2xs) var(--spacing--sm);
	border-top: var(--border);
}

.cancelButton {
	background: transparent;
	border: none;
	font-size: var(--font-size--xs);
	color: var(--color--text--tint-1);
	cursor: pointer;

	&:hover {
		color: var(--color--text);
	}
}

.saveButton {
	background: var(--color--primary);
	border: none;
	border-radius: var(--radius);
	color: #fff;
	font-size: var(--font-size--xs);
	font-weight: var(--font-weight--bold);
	padding: 7px 16px;
	cursor: pointer;
	transition-property: scale;
	transition-duration: 100ms;

	&:active:not(:disabled) {
		scale: 0.96;
	}

	&:disabled {
		opacity: 0.5;
		cursor: default;
	}
}
</style>

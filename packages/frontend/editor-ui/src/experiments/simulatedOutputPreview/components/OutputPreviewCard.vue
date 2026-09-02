<script setup lang="ts">
import { computed, ref } from 'vue';
import { N8nButton, N8nIcon, N8nIconButton } from '@n8n/design-system';
import NodeIcon from '@/app/components/NodeIcon.vue';
import { useNodeTypesStore } from '@/app/stores/nodeTypes.store';
import { GOOGLE_GMAIL_NODE_TYPE } from '@/app/constants/nodeTypes';
import type {
	OutputRecord,
	SimulatedPreview,
	PreviewVerdict,
} from '../simulatedOutputPreview.store';
import SlackMessagePreview from './SlackMessagePreview.vue';
import EmailPreview from './EmailPreview.vue';
import DestinationDropdown from '@/experiments/destinationPreviews/DestinationDropdown.vue';
import type { PreviewDestination } from '@/experiments/destinationPreviews/surfaceDial';
import { useVariantsStore } from '@/experiments/variants/variants.store';

const variants = useVariantsStore();

const props = defineProps<{
	preview: SimulatedPreview;
	/** When set, the output changed since this approved one: render side by side */
	baseline?: OutputRecord | null;
}>();

const emit = defineEmits<{
	verdict: [verdict: PreviewVerdict];
	choose: [choice: 'baseline' | 'new'];
	close: [];
}>();

const nodeTypesStore = useNodeTypesStore();
const nodeType = computed(() => nodeTypesStore.getNodeType(props.preview.nodeType));

const title = computed(() => {
	if (props.preview.kind === 'slack') return 'Slack';
	return props.preview.nodeType === GOOGLE_GMAIL_NODE_TYPE ? 'Gmail' : 'Email';
});

// The rendering surface is fixed by the destination node; this only moves where it would land.
const destination = ref<PreviewDestination>({ kind: 'preview' });
const expanded = ref(false);

/**
 * Model C: ask which of two outputs is better instead of judging one. The two
 * candidates are real — this run against what was last approved for the same
 * node — so no second generation is paid for. A choice only exists when there
 * is something to compare.
 */
const asChoice = computed(() => variants.secondCandidate === 'on' && Boolean(props.baseline));

const baselineText = computed(() => {
	if (!props.baseline) return '';
	const original =
		(props.baseline.kind === 'slack' ? props.baseline.messageText : props.baseline.body) ?? '';
	return props.baseline.correction ?? original;
});

const newText = computed(
	() => (props.preview.kind === 'slack' ? props.preview.messageText : props.preview.body) ?? '',
);

const isLong = computed(() => newText.value.length > 240);

interface DiffPart {
	text: string;
	changed: boolean;
}

/** Keep changed words visible until the shared diff helper lands. */
function diffWords(previous: string, current: string): DiffPart[] {
	const before = previous.match(/\s+|[^\s]+/g) ?? [];
	const after = current.match(/\s+|[^\s]+/g) ?? [];
	const lengths = Array.from({ length: before.length + 1 }, () =>
		Array.from<number>({ length: after.length + 1 }).fill(0),
	);

	for (let beforeIndex = before.length - 1; beforeIndex >= 0; beforeIndex--) {
		for (let afterIndex = after.length - 1; afterIndex >= 0; afterIndex--) {
			lengths[beforeIndex][afterIndex] =
				before[beforeIndex] === after[afterIndex]
					? lengths[beforeIndex + 1][afterIndex + 1] + 1
					: Math.max(lengths[beforeIndex + 1][afterIndex], lengths[beforeIndex][afterIndex + 1]);
		}
	}

	const parts: DiffPart[] = [];
	let beforeIndex = 0;
	let afterIndex = 0;
	while (afterIndex < after.length) {
		if (beforeIndex < before.length && before[beforeIndex] === after[afterIndex]) {
			parts.push({ text: after[afterIndex], changed: false });
			beforeIndex++;
			afterIndex++;
		} else if (
			beforeIndex < before.length &&
			lengths[beforeIndex + 1][afterIndex] >= lengths[beforeIndex][afterIndex + 1]
		) {
			beforeIndex++;
		} else {
			parts.push({ text: after[afterIndex], changed: true });
			afterIndex++;
		}
	}

	return parts;
}

const diffParts = computed(() => diffWords(baselineText.value, newText.value));

const receiptChannel = computed(() => {
	if (destination.value.kind !== 'test') return '';
	return destination.value.dm ? 'DM yourself' : `#${destination.value.channel.replace(/^#/, '')}`;
});
</script>

<template>
	<div
		v-if="destination.kind === 'test'"
		:class="[$style.card, $style.receipt]"
		:data-simulated-preview-card="preview.id"
		data-test-id="simulated-output-receipt"
	>
		<NodeIcon :node-type="nodeType" :size="16" />
		<span :class="$style.title">{{ title }}</span>
		<span :class="$style.receiptDestination">
			<span :class="$style.receiptLabel">Sent to:</span>
			<strong>{{ receiptChannel }}</strong>
		</span>
		<N8nIconButton
			icon="x"
			variant="outline"
			size="small"
			title="Dismiss"
			aria-label="Dismiss output preview"
			data-test-id="simulated-output-receipt-dismiss"
			@click="emit('close')"
		/>
	</div>
	<div
		v-else
		:class="[$style.card, baseline && $style.cardWide]"
		:data-simulated-preview-card="preview.id"
		data-test-id="simulated-output-card"
	>
		<div :class="$style.header">
			<NodeIcon :node-type="nodeType" :size="16" />
			<span :class="$style.title">{{ title }}</span>
			<DestinationDropdown v-model="destination" />
			<N8nIconButton
				icon="x"
				variant="outline"
				size="small"
				title="Close"
				aria-label="Close output preview"
				data-test-id="simulated-output-close"
				@click="emit('close')"
			/>
		</div>
		<div v-if="baseline" :class="$style.compareBody" data-test-id="simulated-output-compare">
			<div :class="[$style.comparePane, !asChoice && $style.comparePaneOld]">
				<span :class="$style.compareLabel">{{
					asChoice ? 'WHAT YOU APPROVED BEFORE' : 'LAST APPROVED'
				}}</span>
				<span :class="$style.compareText">{{ baselineText }}</span>
				<N8nButton
					v-if="asChoice"
					variant="outline"
					size="small"
					data-test-id="simulated-output-choose-baseline"
					@click="emit('choose', 'baseline')"
				>
					This is better
				</N8nButton>
			</div>
			<div :class="$style.comparePane">
				<span :class="$style.compareLabel">THIS RUN</span>
				<span :class="$style.compareText">
					<template v-if="asChoice">{{ newText }}</template>
					<template v-else>
						<template v-for="(part, index) in diffParts" :key="index">
							<mark v-if="part.changed" :class="$style.changed">{{ part.text }}</mark>
							<template v-else>{{ part.text }}</template>
						</template>
					</template>
				</span>
				<N8nButton
					v-if="asChoice"
					variant="outline"
					size="small"
					data-test-id="simulated-output-choose-new"
					@click="emit('choose', 'new')"
				>
					This is better
				</N8nButton>
			</div>
		</div>
		<div
			v-else
			:class="[
				$style.body,
				{ [$style.bodyCollapsed]: isLong && !expanded, [$style.bodyExpanded]: expanded },
			]"
		>
			<SlackMessagePreview
				v-if="preview.kind === 'slack'"
				:channel="preview.channel"
				:message-text="preview.messageText"
				:executed-at="preview.executedAt"
				:expanded="expanded"
			/>
			<EmailPreview
				v-else
				:from="preview.from"
				:to="preview.to"
				:subject="preview.subject"
				:body="preview.body"
				:expanded="expanded"
			/>
			<div v-if="isLong && !expanded" :class="$style.fade" />
			<N8nButton
				v-if="isLong && !expanded"
				:class="$style.showAll"
				variant="outline"
				size="small"
				data-test-id="simulated-output-show-all"
				@click="expanded = true"
			>
				Show all ▾
			</N8nButton>
		</div>
		<div v-if="!asChoice && (!isLong || expanded)" :class="$style.footer">
			<N8nIconButton
				icon="thumbs-down"
				variant="outline"
				size="small"
				title="Not right"
				aria-label="Not right"
				data-test-id="simulated-output-thumbs-down"
				@click="emit('verdict', 'down')"
			/>
			<N8nButton
				variant="outline"
				size="small"
				data-test-id="simulated-output-looks-good"
				@click="emit('verdict', 'up')"
			>
				<span>Looks good</span>
				<N8nIcon icon="thumbs-up" size="small" />
			</N8nButton>
		</div>
	</div>
</template>

<style lang="scss" module>
.card {
	width: 566px;
	max-width: 92vw;
	display: flex;
	flex-direction: column;
	background: var(--color--background--light-2, var(--color--background));
	border: var(--border);
	border-radius: var(--radius--lg);
	box-shadow: 0 6px 16px rgba(0, 0, 0, 0.12);
	overflow: hidden;
}

.header {
	display: flex;
	align-items: center;
	gap: var(--spacing--2xs);
	padding: var(--spacing--xs);
	border-bottom: var(--border);
}

.title {
	flex-grow: 1;
	font-size: var(--font-size--2xs);
	font-weight: var(--font-weight--bold);
	color: var(--color--text);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.body {
	position: relative;
	padding: var(--spacing--xs);
}

.bodyCollapsed {
	max-height: calc(var(--line-height--lg) * 3 + var(--spacing--xl) + var(--spacing--sm));
	overflow: hidden;
}

.fade {
	position: absolute;
	inset: auto 0 0;
	height: var(--spacing--2xl);
	background: linear-gradient(to bottom, transparent, var(--color--background--light-2));
	pointer-events: none;
}

.showAll {
	position: absolute;
	left: 50%;
	bottom: var(--spacing--2xs);
	transform: translateX(-50%);
}

.receipt {
	width: 566px;
	flex-direction: row;
	align-items: center;
	gap: var(--spacing--2xs);
	padding: var(--spacing--2xs) var(--spacing--xs);
}

.receiptDestination {
	display: flex;
	align-items: center;
	gap: var(--spacing--3xs);
	font-size: var(--font-size--2xs);
	color: var(--color--text);
}

.receiptLabel {
	color: var(--color--text--tint-1);
}

.cardWide {
	width: 720px;
}

.compareBody {
	display: flex;
	gap: var(--spacing--2xs);
	padding: var(--spacing--xs);
}

.comparePane {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: var(--spacing--3xs);
	border: var(--border);
	border-radius: var(--radius);
	padding: var(--spacing--2xs) var(--spacing--xs);
}

.comparePaneOld {
	background: var(--color--background);
}

.compareLabel {
	font-size: var(--font-size--3xs);
	font-weight: var(--font-weight--bold);
	letter-spacing: var(--letter-spacing--wide);
	color: var(--color--text--tint-1);
}

.compareText {
	font-size: var(--font-size--xs);
	color: var(--color--text);
	line-height: 1.5;
	white-space: pre-wrap;
	overflow-wrap: anywhere;
	max-height: 180px;
	overflow-y: auto;
}

.changed {
	background: var(--background--warning);
	color: inherit;
	border-radius: var(--radius--4xs);
	padding-inline: var(--spacing--5xs);
}

.footer {
	display: flex;
	align-items: center;
	justify-content: flex-end;
	gap: var(--spacing--2xs);
	padding: var(--spacing--2xs) var(--spacing--xs);
	border-top: var(--border);
}
</style>

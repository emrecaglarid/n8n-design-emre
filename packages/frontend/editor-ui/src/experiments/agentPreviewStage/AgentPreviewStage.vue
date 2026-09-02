<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { N8nText } from '@n8n/design-system';
import { useToast } from '@n8n/composables/useToast';

import { useAgentEvalsStore } from '@/features/agents/agentEvals.store';
import { useAgentChatStream } from '@/features/agents/composables/useAgentChatStream';
import { isDataTableDataset, toCaseSource } from '@/features/agents/utils/agentEvalCases.utils';
import SlackWindow from '@/experiments/destinationPreviews/slack/SlackWindow.vue';
import SlackMessage from '@/experiments/destinationPreviews/slack/SlackMessage.vue';
import DestinationDropdown from '@/experiments/destinationPreviews/DestinationDropdown.vue';
import type { PreviewDestination } from '@/experiments/destinationPreviews/surfaceDial';
import { useAgentCrewStore } from '@/experiments/agentCrew/agentCrew.store';
import ReviewersPopover from '@/experiments/reviewers/ReviewersPopover.vue';
import { agentScope } from '@/experiments/reviewers/reviewers';
import VerdictPanel from '@/experiments/findings/VerdictPanel.vue';
import { keepFirstSentences, softenTone } from '@/experiments/findings/rewrites';
import type {
	ReasonChip,
	VerdictPanelOutput,
	VerdictPanelSave,
} from '@/experiments/findings/verdictPanel.types';

/**
 * AI Trust prototype: chat with the agent where its output will actually live.
 * The composer is a real chat session; the suggestion chips are drafted
 * requests from the agent's own instructions. Judging a reply quietly captures
 * the exchange as a case — the eval set accumulates without the words "eval",
 * "test" or "sample" ever appearing on this surface.
 */
const props = defineProps<{
	projectId: string;
	agentId: string;
	agentName?: string;
	disabled?: boolean;
	canRun?: boolean;
	agentUnsaved?: boolean;
}>();

const toast = useToast();
const store = useAgentEvalsStore();

const projectIdRef = computed(() => props.projectId);
const agentIdRef = computed(() => props.agentId);

/** One preview conversation per agent per browser tab */
function resolveSessionId(): string {
	const key = `n8n-agent-preview-session:${props.agentId}`;
	let id = sessionStorage.getItem(key);
	if (!id) {
		id = crypto.randomUUID();
		sessionStorage.setItem(key, id);
	}
	return id;
}
const sessionId = ref<string | undefined>(resolveSessionId());

const chat = useAgentChatStream({
	projectId: projectIdRef,
	agentId: agentIdRef,
	continueSessionId: sessionId,
});

const agentDisplayName = computed(() => props.agentName?.trim() || 'Your agent');

// ── Destination: where this session's outputs live. Preview sends nothing;
//    a test destination swaps the window to that defused channel. ────────────
const destination = ref<PreviewDestination>({ kind: 'preview' });
const channelName = computed(() =>
	destination.value.kind === 'test' ? destination.value.channel : 'client-requests',
);

// ── Reviewers: the registry sits top-right of the stage, not in the chat ─────
const reviewersScope = computed(() => agentScope(props.agentId));

// ── Tester sends: the crew queues requests here and this session runs them,
//    so everything the Tester does lands in the one preview conversation. ─────
const crew = useAgentCrewStore();
const pendingSends = computed(() => crew.getPendingSends(props.agentId));

/** Requests the Tester sent in this conversation, to attribute their bubbles */
const testerInputs = ref<Set<string>>(new Set());

function isTesterMessage(message: { role: string; content: string }): boolean {
	return message.role === 'user' && testerInputs.value.has(message.content.trim());
}

const displayMessages = computed(() =>
	chat.messages.value.filter((message) => {
		if (message.role === 'user') return true;
		if (message.role !== 'assistant') return false;
		// Tool-call placeholders arrive as empty assistant messages; keep an empty
		// bubble only while it is actively streaming (it renders as typing dots).
		return Boolean(message.content) || message.status === 'streaming';
	}),
);

// ── Suggestion chips: drafted requests from the eval machinery, shown as
//    plain "things you could ask" ────────────────────────────────────────────
const dataset = computed(() => store.getDatasets(props.agentId)[0]);
const caseSource = computed(() => {
	const current = dataset.value;
	if (!current || !isDataTableDataset(current)) return null;
	return toCaseSource(current);
});
const cases = computed(() => (dataset.value ? store.getCases(dataset.value.id) : []));
const usedChipRowIds = ref<Set<number>>(new Set());
const chipCases = computed(() =>
	cases.value.filter((candidate) => !usedChipRowIds.value.has(candidate.rowId)).slice(0, 2),
);

const suggesting = ref(false);
async function onSuggest() {
	suggesting.value = true;
	try {
		await store.generateDraftCases(props.projectId, props.agentId);
		await loadSuggestions();
	} catch (error) {
		toast.showError(error, 'Could not draft suggestions');
	} finally {
		suggesting.value = false;
	}
}

async function loadSuggestions() {
	try {
		await store.fetchDatasets(props.projectId, props.agentId);
		if (caseSource.value) await store.fetchCases(props.projectId, caseSource.value);
	} catch {
		// The chips are a convenience — the composer works without them.
	}
}

// ── Sending ──────────────────────────────────────────────────────────────────
const draft = ref('');

/** The exchange currently on judgement: what was asked, and its case row if known */
const lastExchange = ref<{ text: string; rowId?: number } | null>(null);
const votedVote = ref<'up' | 'down' | null>(null);
const dockOpen = ref(false);

/**
 * A fix replaying in this conversation: the old reply dims, a divider marks
 * the boundary, and the repeated request hides so the new reply sits directly
 * under the divider — before/after reads as one diff.
 */
interface ReplayMarker {
	proposalId: string;
	dimMessageId: string | null;
	boundaryAfterId: string | null;
	hideUserContent: string;
}
const replay = ref<ReplayMarker | null>(null);

function resetJudgement() {
	votedVote.value = null;
	dockOpen.value = false;
}

async function sendText(text: string, rowId?: number) {
	const trimmed = text.trim();
	if (!trimmed || chat.isStreaming.value) return;
	draft.value = '';
	resetJudgement();
	// A new request ends the before/after comparison.
	replay.value = null;
	lastExchange.value = { text: trimmed, rowId };
	if (rowId !== undefined) {
		usedChipRowIds.value = new Set([...usedChipRowIds.value, rowId]);
	}
	try {
		await chat.sendMessage(trimmed);
	} catch (error) {
		toast.showError(error, 'The agent did not respond');
	}
}

function onSendDraft() {
	void sendText(draft.value);
}

// ── Draining the Tester's queued requests through this same session ─────────
let draining = false;

async function drainStageSends() {
	if (draining || chat.isStreaming.value || props.disabled) return;
	const send = crew.takeStageSend(props.agentId);
	if (!send) return;
	draining = true;
	const trimmed = send.input.trim();
	testerInputs.value = new Set([...testerInputs.value, trimmed]);
	if (send.rowId !== undefined) {
		usedChipRowIds.value = new Set([...usedChipRowIds.value, send.rowId]);
	}
	resetJudgement();
	lastExchange.value = { text: trimmed, rowId: send.rowId };
	if (send.proposalId) {
		const messages = chat.messages.value;
		const lastReply = [...messages]
			.reverse()
			.find((message) => message.role === 'assistant' && message.content);
		replay.value = {
			proposalId: send.proposalId,
			dimMessageId: lastReply?.id ?? null,
			boundaryAfterId: messages[messages.length - 1]?.id ?? null,
			hideUserContent: trimmed,
		};
	} else {
		// Any other Tester request moves the conversation on from the replay.
		replay.value = null;
	}
	try {
		await chat.sendMessage(trimmed);
		const reply = [...chat.messages.value]
			.reverse()
			.find((message) => message.role === 'assistant' && message.content);
		crew.resolveStageSend(
			props.agentId,
			send,
			reply && reply.status !== 'error' ? reply.content : '',
		);
	} catch {
		crew.resolveStageSend(props.agentId, send, '');
	} finally {
		draining = false;
		void drainStageSends();
	}
}

watch(
	() => [pendingSends.value.length, chat.isStreaming.value],
	() => void drainStageSends(),
	{ immediate: true },
);

/** The replayed request's own bubble — the design shows the new reply straight under the divider */
const hiddenReplayMessageId = computed(() => {
	const marker = replay.value;
	if (!marker) return null;
	const messages = displayMessages.value;
	const boundary = marker.boundaryAfterId
		? messages.findIndex((message) => message.id === marker.boundaryAfterId)
		: -1;
	const hidden = messages
		.slice(boundary + 1)
		.find(
			(message) => message.role === 'user' && message.content.trim() === marker.hideUserContent,
		);
	return hidden?.id ?? null;
});

// ── Judging: quiet capture into the case set ────────────────────────────────
const canJudge = computed(() => {
	const messages = displayMessages.value;
	const last = messages[messages.length - 1];
	return (
		!chat.isStreaming.value &&
		last?.role === 'assistant' &&
		last.status !== 'error' &&
		lastExchange.value !== null
	);
});

const looksGoodLabel = computed(() => (replay.value && canJudge.value ? 'Keep it' : 'Looks good'));

function onVote(vote: 'up' | 'down') {
	if (!canJudge.value) return;
	if (vote === 'down') {
		votedVote.value = 'down';
		dockOpen.value = true;
		return;
	}
	votedVote.value = 'up';
	dockOpen.value = false;
	if (replay.value) {
		// Keeping the replayed reply settles the verdict that led to the fix.
		crew.acceptProposal(props.agentId, replay.value.proposalId);
	}
	void captureExchange('');
}

// ── The docked reject panel: one output, anchored to the turn under judgement ─
const lastReply = computed(() =>
	[...displayMessages.value]
		.reverse()
		.find((message) => message.role === 'assistant' && Boolean(message.content)),
);

const panelOutputs = computed<VerdictPanelOutput[]>(() => {
	const reply = lastReply.value;
	const exchange = lastExchange.value;
	if (!reply || !exchange) return [];
	const index = displayMessages.value.filter(
		(message) => message.role === 'assistant' && message.content,
	).length;
	return [
		{
			id: reply.id,
			title: props.agentName ?? 'Agent',
			kind: 'chat',
			text: reply.content,
			anchor: { kind: 'turn', index: Math.max(0, index - 1), request: exchange.text },
		},
	];
});

const PANEL_CHIPS: ReasonChip[] = [
	{ label: 'Factually wrong' },
	{ label: 'Overpromised a timeline' },
	{ label: 'Shorten ↻', rewrite: keepFirstSentences },
	{ label: 'Change tone ↻', rewrite: softenTone },
];

async function onPanelSave(details: VerdictPanelSave) {
	const exchange = lastExchange.value;
	const reply = lastReply.value;
	dockOpen.value = false;
	votedVote.value = 'down';
	if (exchange && reply) {
		// The verdict has a consequence: the Builder turns it into an instruction
		// change and replays the same request here.
		crew.reportStageVerdict(props.projectId, props.agentId, {
			request: exchange.text,
			reply: reply.content,
			reason: details.reason,
			scope: details.findings[0]?.scope,
			replacement: details.correction,
			findings: details.findings,
			chipLabels: details.chipsTapped,
		});
	}
	await captureExchange(details.reason);
}

function onPanelCancel() {
	dockOpen.value = false;
	votedVote.value = null;
}

async function captureExchange(whatToCheck: string) {
	const exchange = lastExchange.value;
	const source = caseSource.value;
	if (!exchange || !source) return;
	try {
		if (exchange.rowId !== undefined) {
			if (whatToCheck) {
				await store.updateCase(props.projectId, source, exchange.rowId, {
					input: exchange.text,
					whatToCheck,
				});
			}
		} else {
			await store.createCase(props.projectId, source, {
				input: exchange.text,
				whatToCheck,
			});
		}
		flyToEvalsTab();
	} catch (error) {
		toast.showError(error, 'Could not save that');
	}
}

// ── Fly-to-Evals: the judgement's visible destination ───────────────────────
const windowWrapper = ref<HTMLElement | null>(null);

function flyToEvalsTab() {
	const source = windowWrapper.value;
	const tabs = document.querySelector('[data-testid="agent-header-tabs"]');
	const target = tabs
		? Array.from(tabs.querySelectorAll<HTMLElement>('*')).find(
				(el) => el.childElementCount === 0 && el.textContent?.trim() === 'Outputs',
			)
		: undefined;
	if (!source || !target) return;

	const from = source.getBoundingClientRect();
	const to = target.getBoundingClientRect();
	const ghost = source.cloneNode(true) as HTMLElement;
	Object.assign(ghost.style, {
		position: 'fixed',
		left: `${from.left}px`,
		top: `${from.top}px`,
		width: `${from.width}px`,
		height: `${from.height}px`,
		margin: '0',
		zIndex: '9999',
		pointerEvents: 'none',
		transformOrigin: 'top left',
		transition: 'transform 480ms cubic-bezier(0.4, 0, 0.2, 1), opacity 480ms ease-in',
	});
	document.body.appendChild(ghost);
	requestAnimationFrame(() => {
		const scale = Math.max(0.04, Math.min(to.width / from.width, to.height / from.height));
		const dx = to.left + to.width / 2 - (from.left + (from.width * scale) / 2);
		const dy = to.top + to.height / 2 - (from.top + (from.height * scale) / 2);
		ghost.style.transform = `translate(${dx}px, ${dy}px) scale(${scale})`;
		ghost.style.opacity = '0.15';
		setTimeout(() => ghost.remove(), 500);
	});
}

onMounted(() => {
	void chat.loadHistory();
	void loadSuggestions();
});
</script>

<template>
	<div :class="$style.stage" data-testid="agent-preview-stage">
		<template v-if="agentUnsaved">
			<N8nText color="text-light">Save the agent to try it out.</N8nText>
		</template>

		<template v-else>
			<div :class="$style.stageToolbar">
				<span />
				<DestinationDropdown v-model="destination" dark preview-label="Preview only" />
				<div :class="$style.reviewers">
					<ReviewersPopover :scope-key="reviewersScope" theme="dark" />
				</div>
			</div>

			<div :class="$style.stageBody">
				<div :class="$style.stageMain">
					<div ref="windowWrapper" :class="$style.windowWrapper">
						<SlackWindow
							v-model="draft"
							:channel-name="channelName"
							simulated-label=""
							interactive
							:send-disabled="chat.isStreaming.value || disabled"
							@send="onSendDraft"
						>
							<div :class="$style.channelIntro">
								This is the very beginning of <b>#{{ channelName }}</b
								>. {{ agentDisplayName }} is here — say something to see how it responds.
							</div>
							<template v-for="message in displayMessages" :key="message.id">
								<div
									v-if="message.id !== hiddenReplayMessageId"
									:class="[
										$style.messageSlot,
										replay && message.id === replay.dimMessageId && $style.dimmed,
									]"
								>
									<SlackMessage
										:author-name="
											message.role === 'user'
												? isTesterMessage(message)
													? 'Tester'
													: 'You'
												: agentDisplayName
										"
										:text="message.content"
										:app-badge="message.role === 'assistant'"
										:avatar-color="
											message.role === 'assistant'
												? '#E8912D'
												: isTesterMessage(message)
													? '#3C8C69'
													: '#4A7DAB'
										"
										:pending="message.status === 'streaming' && !message.content"
										:error="message.status === 'error'"
									/>
								</div>
								<div
									v-if="replay && message.id === replay.boundaryAfterId"
									:class="$style.replayDivider"
									data-testid="agent-preview-replay-divider"
								>
									<span>same request, replayed after the fix</span>
								</div>
							</template>
							<template #beforeComposer>
								<div v-if="chipCases.length > 0 || cases.length === 0" :class="$style.chipRow">
									<button
										v-for="chip in chipCases"
										:key="chip.rowId"
										:class="$style.chip"
										:disabled="chat.isStreaming.value || disabled"
										data-testid="agent-preview-suggestion"
										@click="sendText(chip.input, chip.rowId)"
									>
										{{ chip.input }}
									</button>
									<button
										v-if="cases.length === 0"
										:class="[$style.chip, $style.suggestChip]"
										:disabled="suggesting || disabled"
										data-testid="agent-preview-suggest"
										@click="onSuggest"
									>
										{{ suggesting ? 'Thinking…' : '✨ Suggest something to ask' }}
									</button>
								</div>
							</template>
						</SlackWindow>
					</div>

					<div :class="$style.stageControls">
						<span :class="$style.stageHint">{{ canJudge ? 'How was that reply?' : '' }}</span>
						<div :class="$style.verdictGroup">
							<button
								:class="[$style.thumbDownButton, votedVote === 'down' && $style.thumbDownSelected]"
								:disabled="!canJudge"
								title="Not right"
								data-testid="agent-preview-vote-down"
								@click="onVote('down')"
							>
								<svg
									width="18"
									height="18"
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									stroke-width="2"
									stroke-linecap="round"
									stroke-linejoin="round"
								>
									<path d="M17 14V2" />
									<path
										d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z"
									/>
								</svg>
							</button>
							<button
								:class="[$style.looksGoodButton, votedVote === 'up' && $style.looksGoodSelected]"
								:disabled="!canJudge"
								data-testid="agent-preview-vote-up"
								@click="onVote('up')"
							>
								<svg
									width="17"
									height="17"
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									stroke-width="2"
									stroke-linecap="round"
									stroke-linejoin="round"
								>
									<path d="M7 10v12" />
									<path
										d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"
									/>
								</svg>
								{{ looksGoodLabel }}
							</button>
						</div>
					</div>
				</div>

				<Transition
					:enter-active-class="$style.dockActive"
					:leave-active-class="$style.dockActive"
					:enter-from-class="$style.dockHidden"
					:leave-to-class="$style.dockHidden"
				>
					<VerdictPanel
						v-if="dockOpen && panelOutputs.length > 0"
						:class="$style.dock"
						:outputs="panelOutputs"
						:active-id="panelOutputs[0].id"
						theme="dark"
						title="Fix the reply or select part of it to troubleshoot"
						:chips="PANEL_CHIPS"
						note-placeholder="Anything to add? (Optional)"
						phase="editing"
						data-testid="agent-preview-verdict-panel"
						@save="onPanelSave"
						@cancel="onPanelCancel"
					/>
				</Transition>
			</div>
		</template>
	</div>
</template>

<style lang="scss" module>
.stage {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: flex-start;
	gap: 14px;
	width: 100%;
	flex-grow: 1;
	min-height: 0;
	padding: 32px 40px;
	background: radial-gradient(120% 130% at 50% 0%, #4a154b 0%, #2c0b2d 55%, #1a061b 100%);
}

.stageToolbar {
	display: grid;
	grid-template-columns: 1fr auto 1fr;
	align-items: center;
	width: 100%;
}

.reviewers {
	justify-self: end;
}

.stageBody {
	display: flex;
	gap: var(--spacing--md);
	flex: 1;
	min-height: 0;
	width: 100%;
}

.stageMain {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 14px;
	flex: 1;
	min-width: 20rem;
	min-height: 0;
}

.dock {
	flex: 0 0 var(--agent-stage-dock-width, 23.75rem);
	height: 100%;
	border-radius: var(--radius--lg);
	overflow: hidden;
	background: var(--color--background--light-2);
}

.dockActive {
	transition:
		flex-basis 240ms cubic-bezier(0.4, 0, 0.2, 1),
		opacity 200ms ease;
}

.dockHidden {
	flex-basis: 0;
	opacity: 0;
}

.windowWrapper {
	display: flex;
	width: 100%;
	max-width: 680px;
	flex-grow: 1;
	min-height: 0;
}

.channelIntro {
	padding: 4px 20px 12px;
	font-size: 13px;
	color: #616061;
	text-wrap: pretty;
}

.messageSlot {
	transition:
		opacity 300ms ease,
		filter 300ms ease;
}

.dimmed {
	opacity: 0.55;
	filter: saturate(0.6);
}

.replayDivider {
	display: flex;
	align-items: center;
	gap: 12px;
	padding: 6px 20px;
	font-size: 12px;
	color: #616061;

	span {
		white-space: nowrap;
	}

	&::before,
	&::after {
		content: '';
		flex: 1;
		height: 1px;
		background: rgba(29, 28, 29, 0.13);
	}
}

.chipRow {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
}

.chip {
	max-width: 100%;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	background: #fff;
	border: 1px solid rgba(29, 28, 29, 0.25);
	border-radius: 16px;
	padding: 5px 12px;
	font-size: 12px;
	color: #1d1c1d;
	cursor: pointer;
	transition-property: scale, background-color;
	transition-duration: 100ms;

	&:hover:not(:disabled) {
		background: #f6f6f6;
	}

	&:active:not(:disabled) {
		scale: 0.96;
	}

	&:disabled {
		opacity: 0.5;
		cursor: default;
	}
}

.suggestChip {
	border-style: dashed;
	color: #616061;
}

.stageControls {
	display: flex;
	align-items: center;
	justify-content: space-between;
	width: 100%;
	max-width: 680px;
}

.stageHint {
	font-size: var(--font-size--2xs);
	color: rgba(255, 255, 255, 0.65);
}

.verdictGroup {
	display: flex;
	align-items: center;
	gap: 10px;
}

.thumbDownButton {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 44px;
	height: 40px;
	background: #fff;
	border: 1px solid rgba(0, 0, 0, 0.15);
	border-radius: var(--radius--md);
	color: var(--color--text);
	cursor: pointer;
	transition-property: scale;
	transition-duration: 100ms;

	&:active:not(:disabled) {
		scale: 0.96;
	}

	&:disabled {
		opacity: 0.4;
		cursor: default;
	}
}

.thumbDownSelected {
	border-color: var(--color--primary);
	color: var(--color--primary);
}

.looksGoodButton {
	display: flex;
	align-items: center;
	gap: 8px;
	height: 40px;
	padding: 0 16px;
	background: var(--color--primary);
	border: none;
	border-radius: var(--radius--md);
	color: #fff;
	font-size: var(--font-size--2xs);
	font-weight: var(--font-weight--bold);
	cursor: pointer;
	transition-property: scale, filter;
	transition-duration: 100ms;

	&:hover:not(:disabled) {
		filter: brightness(1.05);
	}

	&:active:not(:disabled) {
		scale: 0.96;
	}

	&:disabled {
		opacity: 0.4;
		cursor: default;
	}
}

.looksGoodSelected {
	filter: saturate(0.7) brightness(0.95);
}
</style>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { N8nButton } from '@n8n/design-system';

import { useCanvasOperations } from '@/app/composables/useCanvasOperations';
import type { Finding } from '@/experiments/findings/findings';
import ManageReviewersModal from '@/experiments/reviewers/ManageReviewersModal.vue';
import ReviewerAvatar from '@/experiments/reviewers/ReviewerAvatar.vue';
import ReviewerAvatarStack from '@/experiments/reviewers/ReviewerAvatarStack.vue';
import ReviewersList from '@/experiments/reviewers/ReviewersList.vue';
import RuleDraftPanel from '@/experiments/reviewers/RuleDraftPanel.vue';
import { workflowScope } from '@/experiments/reviewers/reviewers';
import { useReviewersStore } from '@/experiments/reviewers/reviewers.store';
import {
	OUTPUTS_TAB_MOCK_RUNS,
	OUTPUTS_TAB_MOCK_SUMMARY,
	type OutputsTabMockOutput,
} from '../mock/outputsTabMock';
import { useSimulatedOutputPreviewStore, type OutputRecord } from '../simulatedOutputPreview.store';
import EmailPreview from './EmailPreview.vue';
import SlackMessagePreview from './SlackMessagePreview.vue';

interface DisplayOutput extends OutputsTabMockOutput {
	id: string;
	executedAt: number;
}
interface DisplayRun {
	runId: string;
	label: string;
	executedAt: number;
	triggerSummary: string;
	outputs: DisplayOutput[];
	reviewedBy: string[];
	findings: Finding[];
	status: 'open' | 'approved' | 'not-reviewed';
	mock: boolean;
}

const store = useSimulatedOutputPreviewStore();
const reviewersStore = useReviewersStore();
const canvasOperations = useCanvasOperations();
const manageOpen = ref(false);
const sortOrder = ref<'newest' | 'oldest'>('newest');
const sortOptions = [
	{ label: 'Newest first', value: 'newest' },
	{ label: 'Oldest first', value: 'oldest' },
];
const workflowId = computed(() => store.currentWorkflowId ?? 'invoice-notifications');
const scopeKey = computed(() => workflowScope(workflowId.value));

function recordText(record: OutputRecord): string {
	return (record.kind === 'slack' ? record.messageText : record.body) ?? '';
}

function formatRunTime(timestamp: number): string {
	const date = new Date(timestamp);
	const now = new Date();
	const yesterday = new Date(now);
	yesterday.setDate(now.getDate() - 1);
	const time = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
	if (date.toDateString() === now.toDateString()) return `Today · ${time}`;
	if (date.toDateString() === yesterday.toDateString()) return `Yesterday · ${time}`;
	return `${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} · ${time}`;
}

const realRuns = computed<DisplayRun[]>(() => {
	const groups = new Map<string, OutputRecord[]>();
	for (const record of store.records) {
		const runId = record.runId ?? record.id;
		groups.set(runId, [...(groups.get(runId) ?? []), record]);
	}
	return [...groups.entries()].map(([runId, records]) => {
		const executedAt = Math.max(...records.map((record) => record.executedAt));
		const findings = records.flatMap((record) => record.findings ?? []);
		const reviewedBy = [...new Set(records.flatMap((record) => record.reviewedBy ?? []))];
		if (reviewedBy.length === 0 && records.some((record) => record.verdict)) reviewedBy.push('you');
		const hasOpen = findings.some((finding) => finding.status === 'open');
		return {
			runId,
			label: formatRunTime(executedAt),
			executedAt,
			triggerSummary: records[0]?.triggerSummary ?? 'Manual run',
			outputs: records.map((record) => ({
				id: record.id,
				kind: record.kind,
				nodeName: record.nodeName,
				channel: record.channel,
				from: record.from,
				to: record.to,
				subject: record.subject,
				text: recordText(record),
				executedAt: record.executedAt,
			})),
			reviewedBy,
			findings,
			status: hasOpen
				? 'open'
				: records.some((record) => record.verdict)
					? 'approved'
					: 'not-reviewed',
			mock: false,
		};
	});
});

const mockRuns = computed<DisplayRun[]>(() =>
	OUTPUTS_TAB_MOCK_RUNS.map((run) => ({
		...run,
		outputs: run.outputs.map((output, index) => ({
			...output,
			id: `${run.runId}-${output.kind}-${index}`,
			executedAt: run.executedAt,
		})),
	})),
);
const runs = computed(() => {
	const real = [...realRuns.value].sort((a, b) => b.executedAt - a.executedAt);
	const mock = [...mockRuns.value].sort((a, b) => b.executedAt - a.executedAt);
	const all = [...real, ...mock];
	return sortOrder.value === 'newest' ? all : all.reverse();
});
const summary = computed(() => ({
	runs: OUTPUTS_TAB_MOCK_SUMMARY.runs + realRuns.value.length,
	reviewed:
		OUTPUTS_TAB_MOCK_SUMMARY.reviewed +
		realRuns.value.filter((run) => run.status !== 'not-reviewed').length,
	flaggedByRules:
		OUTPUTS_TAB_MOCK_SUMMARY.flaggedByRules +
		realRuns.value.filter((run) => run.findings.some((finding) => finding.source.kind === 'n8n'))
			.length,
	open:
		OUTPUTS_TAB_MOCK_SUMMARY.open + realRuns.value.filter((run) => run.status === 'open').length,
}));
const selectedRun = computed(() => {
	const route = store.listRoute;
	return route.kind === 'run'
		? (runs.value.find((run) => run.runId === route.runId) ?? null)
		: null;
});
const selectedRule = computed(() => {
	const route = store.listRoute;
	return route.kind === 'rule' ? reviewersStore.getDraftRule(route.ruleId) : undefined;
});

function destinationSummary(run: DisplayRun): string {
	return [
		...new Set(run.outputs.map((output) => (output.kind === 'slack' ? 'Slack' : 'Gmail'))),
	].join(' + ');
}
function openFindings(run: DisplayRun): number {
	return run.findings.filter((finding) => finding.status === 'open').length;
}
function outputForFinding(run: DisplayRun, finding: Finding): DisplayOutput | undefined {
	return run.outputs.find((output) => output.text === finding.output) ?? run.outputs[0];
}
function findingMeta(run: DisplayRun, finding: Finding): string {
	const destination =
		outputForFinding(run, finding)?.kind === 'email' ? 'Gmail output' : 'Slack output';
	const field = finding.cause?.fieldName
		? ` · ${finding.cause.fieldName.replaceAll('_', ' ')}`
		: '';
	const cause = finding.cause?.nodeName
		? ` · traced to ${finding.cause.nodeName}${finding.cause.fieldName ? ` › ${finding.cause.fieldName}` : ''}`
		: '';
	return `${destination}${field}${cause}`;
}
function findingStatus(finding: Finding): string {
	if (finding.source.kind === 'n8n') return finding.status === 'open' ? 'FLAGGED' : 'QUIET';
	return finding.status === 'open' ? 'OPEN' : 'ACCEPTED';
}
function reviewerId(finding: Finding): string {
	return finding.source.kind === 'n8n' ? 'rule-lose-emoji' : 'anna';
}
function onFixNode(finding: Finding) {
	if (!finding.cause?.nodeName) return;
	store.closeOutputs();
	canvasOperations.setNodeActiveByName(finding.cause.nodeName, 'other');
}
function onExport() {
	const blob = new Blob([JSON.stringify(store.records, null, 2)], { type: 'application/json' });
	const url = URL.createObjectURL(blob);
	const link = document.createElement('a');
	link.href = url;
	link.download = `outputs-${store.currentWorkflowId ?? 'workflow'}.json`;
	link.click();
	URL.revokeObjectURL(url);
}
</script>

<template>
	<div :class="$style.view" data-test-id="workflow-outputs-view">
		<template v-if="store.listRoute.kind === 'run'">
			<div v-if="selectedRun" :class="$style.detail">
				<div :class="$style.detailHeader">
					<button type="button" :class="$style.back" @click="store.openList({ kind: 'runs' })">
						‹ Outputs
					</button>
					<span :class="$style.runPill">Manual run · {{ selectedRun.label.toLowerCase() }}</span>
					<span :class="$style.judged">
						judged {{ selectedRun.outputs.length }} of {{ selectedRun.outputs.length }} outputs ·
						{{ openFindings(selectedRun) }} open finding
					</span>
				</div>
				<div :class="$style.previewGrid">
					<section
						v-for="output in selectedRun.outputs"
						:key="output.id"
						:class="$style.previewCard"
					>
						<h3 :class="$style.previewLabel">
							{{ output.kind === 'slack' ? 'SLACK' : 'GMAIL' }} · PREVIEW
						</h3>
						<SlackMessagePreview
							v-if="output.kind === 'slack'"
							:channel="output.channel"
							:message-text="output.text"
							:executed-at="output.executedAt"
						/>
						<EmailPreview
							v-else
							:from="output.from"
							:to="output.to"
							:subject="output.subject"
							:body="output.text"
						/>
					</section>
				</div>
				<section :class="$style.findings">
					<h2 :class="$style.findingsTitle">Findings</h2>
					<div v-if="selectedRun.findings.length === 0" :class="$style.empty">
						No findings on this run
					</div>
					<div
						v-for="finding in selectedRun.findings"
						:key="finding.id"
						:class="[$style.finding, { [$style.ruleFinding]: finding.source.kind === 'n8n' }]"
					>
						<ReviewerAvatar
							v-if="reviewersStore.getReviewer(scopeKey, reviewerId(finding))"
							:reviewer="reviewersStore.getReviewer(scopeKey, reviewerId(finding))!"
							size="medium"
						/>
						<div :class="$style.findingText">
							<strong>{{ finding.source.name }} · {{ finding.body.reason }}</strong>
							<span>{{ findingMeta(selectedRun, finding) }}</span>
						</div>
						<span :class="[$style.findingState, { [$style.openState]: finding.status === 'open' }]">
							{{ findingStatus(finding) }}
						</span>
						<N8nButton
							v-if="finding.status === 'open' && finding.cause?.nodeName"
							variant="outline"
							size="small"
							@click="onFixNode(finding)"
						>
							Fix the node
						</N8nButton>
					</div>
				</section>
			</div>
			<div v-else :class="$style.notFound">
				Run not found
				<N8nButton variant="outline" @click="store.openList({ kind: 'runs' })">Outputs</N8nButton>
			</div>
		</template>

		<div v-else :class="$style.runsLayout">
			<main :class="$style.runsMain">
				<div :class="$style.headerRow">
					<div>
						<h1 :class="$style.title">Outputs</h1>
						<p :class="$style.summary">
							{{ summary.runs }} runs · {{ summary.reviewed }} reviewed ·
							{{ summary.flaggedByRules }} flagged by rules · {{ summary.open }} open
						</p>
					</div>
					<div :class="$style.headerActions">
						<select v-model="sortOrder" :class="$style.sort" data-testid="outputs-sort">
							<option v-for="option in sortOptions" :key="option.value" :value="option.value">
								{{ option.label }}
							</option>
						</select>
						<N8nButton variant="outline" size="small" @click="onExport">Export</N8nButton>
					</div>
				</div>
				<div :class="$style.runList">
					<button
						v-for="run in runs"
						:key="run.runId"
						type="button"
						:class="[$style.runRow, { [$style.openRun]: run.status === 'open' }]"
						@click="store.openList({ kind: 'run', runId: run.runId })"
					>
						<span :class="$style.runTime">{{ run.label }}</span>
						<span :class="$style.runOutput">
							<strong>{{ destinationSummary(run) }}:</strong> “{{ run.outputs[0]?.text }}”
						</span>
						<ReviewerAvatarStack
							:scope-key="scopeKey"
							:ids="run.reviewedBy"
							size="xsmall"
							:count-unadded="false"
						/>
						<span v-if="run.status === 'open'" :class="[$style.status, $style.statusOpen]">
							{{ openFindings(run) }} open
						</span>
						<span
							v-else-if="run.status === 'approved'"
							:class="[$style.status, $style.statusApproved]"
						>
							Approved
						</span>
						<span v-else :class="[$style.status, $style.statusMuted]">Not reviewed</span>
					</button>
				</div>
			</main>

			<aside v-if="store.listRoute.kind === 'runs'" :class="$style.sidebar">
				<ReviewersList :scope-key="scopeKey" @manage="manageOpen = true" />
				<section>
					<h2 :class="$style.rulesTitle">RULES — FROM YOUR CORRECTIONS</h2>
					<button
						v-for="rule in reviewersStore.draftRules"
						:key="rule.id"
						type="button"
						:class="$style.ruleRow"
						@click="store.openList({ kind: 'rule', ruleId: rule.id })"
					>
						<span :class="$style.ruleAvatar">R</span>
						<span :class="$style.ruleText">
							<strong>“{{ rule.text }}”</strong>
							<small>{{
								rule.status === 'enabled' ? 'Enabled · observing' : `Draft — ${rule.origin}`
							}}</small>
						</span>
					</button>
				</section>
			</aside>

			<RuleDraftPanel
				v-if="store.listRoute.kind === 'rule' && selectedRule"
				:rule="selectedRule"
				:scope-key="scopeKey"
				@close="store.openList({ kind: 'runs' })"
				@open-run="store.openList({ kind: 'run', runId: $event })"
			/>
		</div>
		<ManageReviewersModal v-model:open="manageOpen" :scope-key="scopeKey" />
	</div>
</template>

<style lang="scss" module>
.view {
	position: fixed;
	inset: var(--navbar--height, 65px) 0 0;
	z-index: 50;
	background: var(--color--background);
	overflow: auto;
}
.runsLayout {
	display: flex;
	min-height: 100%;
}
.runsMain {
	min-width: 0;
	flex: 1;
	padding: var(--spacing--xl) var(--spacing--lg);
}
.headerRow,
.headerActions,
.detailHeader {
	display: flex;
	align-items: center;
}
.headerRow {
	justify-content: space-between;
	gap: var(--spacing--md);
	margin-bottom: var(--spacing--md);
}
.headerActions {
	gap: var(--spacing--2xs);
}
.title {
	margin: 0;
	font-size: var(--font-size--xl);
	color: var(--color--text);
}
.summary {
	margin: var(--spacing--4xs) 0 0;
	font-size: var(--font-size--sm);
	color: var(--color--text--tint-1);
}
.runList {
	display: flex;
	flex-direction: column;
	background: var(--color--background--light-2);
	border: var(--border);
	border-radius: var(--radius--lg);
	overflow: hidden;
}
.runRow {
	display: grid;
	grid-template-columns: 10rem minmax(12rem, 1fr) auto 6.5rem;
	align-items: center;
	gap: var(--spacing--sm);
	width: 100%;
	padding: var(--spacing--sm);
	border: 0;
	border-bottom: var(--border);
	background: transparent;
	color: var(--color--text);
	text-align: left;
	cursor: pointer;
}
.runRow:last-child {
	border-bottom: 0;
}
.runRow:hover {
	background: var(--color--background);
}
.openRun {
	background: var(--color--warning--tint-2);
}
.status {
	justify-self: end;
	font-size: var(--font-size--2xs);
	font-weight: var(--font-weight--bold);
	white-space: nowrap;
}
.statusOpen {
	color: var(--color--danger);
}
.statusApproved {
	color: var(--color--success);
}
.statusMuted {
	color: var(--color--text--tint-1);
	font-weight: var(--font-weight--regular);
}
.sort {
	padding: var(--spacing--4xs) var(--spacing--xs);
	border: var(--border);
	border-radius: var(--radius);
	background: var(--color--background--light-2);
	color: var(--color--text);
	font: inherit;
	font-size: var(--font-size--2xs);
}
.runTime {
	font-size: var(--font-size--2xs);
	font-weight: var(--font-weight--bold);
}
.runOutput {
	min-width: 0;
	overflow: hidden;
	font-size: var(--font-size--sm);
	text-overflow: ellipsis;
	white-space: nowrap;
}
.sidebar {
	display: flex;
	width: 18rem;
	min-width: 18rem;
	flex-direction: column;
	gap: var(--spacing--md);
	padding: var(--spacing--xl) var(--spacing--md);
	border-left: var(--border);
	background: var(--color--background--light-2);
}
.rulesTitle {
	margin: 0 0 var(--spacing--2xs);
	font-size: var(--font-size--3xs);
	letter-spacing: 0.04em;
	color: var(--color--text--tint-1);
}
.ruleRow {
	display: flex;
	align-items: flex-start;
	gap: var(--spacing--xs);
	width: 100%;
	padding: var(--spacing--xs);
	border: var(--border);
	border-radius: var(--radius--lg);
	background: var(--color--warning--tint-2);
	text-align: left;
	cursor: pointer;
}
.ruleAvatar {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 28px;
	height: 28px;
	flex-shrink: 0;
	border: 1.5px dashed var(--color--text--tint-1);
	border-radius: 50%;
	font-size: var(--font-size--3xs);
	font-weight: var(--font-weight--bold);
}
.ruleText {
	display: flex;
	min-width: 0;
	flex-direction: column;
	gap: var(--spacing--4xs);
	font-size: var(--font-size--2xs);
	color: var(--color--text);
}
.ruleText small {
	color: var(--color--text--tint-1);
}
.detail {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--md);
	padding: var(--spacing--xl) var(--spacing--lg);
}
.detailHeader {
	gap: var(--spacing--sm);
}
.back {
	padding: 0;
	border: 0;
	background: transparent;
	color: var(--color--primary);
	font-size: var(--font-size--sm);
	cursor: pointer;
}
.runPill {
	padding: var(--spacing--4xs) var(--spacing--xs);
	border-radius: var(--radius--pill);
	background: var(--color--foreground--tint-1);
	font-size: var(--font-size--2xs);
	font-weight: var(--font-weight--bold);
}
.judged {
	font-size: var(--font-size--2xs);
	color: var(--color--text--tint-1);
}
.previewGrid {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: var(--spacing--md);
}
.previewCard {
	min-width: 0;
	padding: var(--spacing--sm);
	border: var(--border);
	border-radius: var(--radius--lg);
	background: var(--color--background--light-2);
}
.previewLabel {
	margin: 0 0 var(--spacing--xs);
	font-size: var(--font-size--3xs);
	letter-spacing: 0.04em;
	color: var(--color--text--tint-1);
}
.findings {
	border: var(--border);
	border-radius: var(--radius--lg);
	background: var(--color--background--light-2);
	overflow: hidden;
}
.findingsTitle {
	margin: 0;
	padding: var(--spacing--sm);
	border-bottom: var(--border);
	font-size: var(--font-size--md);
}
.finding {
	display: flex;
	align-items: center;
	gap: var(--spacing--sm);
	padding: var(--spacing--sm);
	border-bottom: var(--border);
}
.finding:last-child {
	border-bottom: 0;
}
.ruleFinding {
	background: var(--color--warning--tint-2);
}
.findingText {
	display: flex;
	min-width: 0;
	flex: 1;
	flex-direction: column;
	gap: var(--spacing--4xs);
	font-size: var(--font-size--2xs);
}
.findingText span {
	color: var(--color--text--tint-1);
}
.findingState {
	font-size: var(--font-size--3xs);
	font-weight: var(--font-weight--bold);
	color: var(--color--success);
}
.openState {
	color: var(--color--danger);
}
.empty,
.notFound {
	padding: var(--spacing--lg);
	font-size: var(--font-size--sm);
	color: var(--color--text--tint-1);
}
.notFound {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: var(--spacing--sm);
	height: 100%;
}
@media (max-width: 900px) {
	.sidebar {
		display: none;
	}
	.previewGrid {
		grid-template-columns: 1fr;
	}
	.runRow {
		grid-template-columns: 8rem minmax(10rem, 1fr) auto;
	}
}
</style>

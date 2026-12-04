import { describe, it, expect, vi, beforeEach } from 'vitest';
import { configure, within } from '@testing-library/vue';
import { createTestingPinia } from '@pinia/testing';
import userEvent from '@testing-library/user-event';
import { flushPromises } from '@vue/test-utils';
import type { AgentTwinReport, AgentTwinReportRow } from '@n8n/api-types';
import { i18n } from '@n8n/i18n';

import { createComponentRenderer } from '@/__tests__/render';
import { AGENT_CONFIG_WRITE_KEY } from '../components/agentBuilderInjectionKeys';
import AgentTwinPanel from '../components/AgentTwinPanel.vue';

configure({ testIdAttribute: 'data-testid' });

const api = vi.hoisted(() => ({
	getTwinReport: vi.fn(),
	acceptTwinReport: vi.fn(),
	dismissTwinReport: vi.fn(),
}));
vi.mock('../agentEvals.api', () => api);

const { showError } = vi.hoisted(() => ({ showError: vi.fn() }));
vi.mock('@n8n/composables/useToast', () => ({
	useToast: () => ({ showError }),
}));

// Echo the key and its values, so tests can assert on what was asked for.
vi.mock('@n8n/i18n', async (importOriginal) => ({
	...(await importOriginal()),
	useI18n: () => ({
		baseText: (key: string, opts?: { interpolate?: Record<string, string> }) =>
			opts?.interpolate ? `${key}:${Object.values(opts.interpolate).join(',')}` : key,
	}),
}));

vi.mock('../components/AgentSessionTimelinePanel.vue', () => ({
	default: {
		name: 'AgentSessionTimelinePanel',
		props: ['projectId', 'agentId', 'threadId', 'personalisation'],
		template: '<div data-testid="session-timeline-stub" :data-thread-id="threadId" />',
	},
}));

const DrawerStub = {
	name: 'ElDrawer',
	props: ['modelValue'],
	emits: ['close'],
	template: '<div v-if="modelValue" data-testid="drawer-stub"><slot /></div>',
};

const DropdownStub = {
	name: 'N8nDropdownMenu',
	props: ['items', 'disabled', 'placement'],
	emits: ['select'],
	template: `<div><slot name="trigger" />
		<button v-for="item in items" :key="item.id" :data-testid="'dismiss-' + item.id"
			@click="$emit('select', item.id)">{{ item.label }}</button></div>`,
};

const row = (overrides: Partial<AgentTwinReportRow>): AgentTwinReportRow => ({
	threadId: 't1',
	sessionTitle: 'Order lookup',
	turn: 0,
	kind: 'flagged',
	input: 'Where is my order?',
	recordedReply: 'I cannot help.',
	originalReply: 'I cannot help.',
	twinReply: 'I can check that order.',
	fixed: true,
	reasoning: 'The reply offers a next step.',
	history: [],
	toolCalls: [],
	twinToolCalls: [],
	...overrides,
});

const report = (overrides: Partial<AgentTwinReport> = {}): AgentTwinReport => ({
	agentId: 'a1',
	createdAt: '2026-11-16T00:00:00.000Z',
	status: 'better',
	state: 'open',
	checkedConversations: 12,
	title: 'Your agent can handle failed order lookups better',
	summary: 'It now offers a next step.',
	rule: 'Offer a next step when a lookup fails.',
	suggestion: 'When a lookup fails, offer a next step.',
	currentInstructions: 'Be helpful.',
	twinInstructions: 'Be helpful.\nWhen a lookup fails, offer a next step.',
	flaggedCount: 3,
	fixedCount: 2,
	healthyCount: 5,
	healthyLosses: 1,
	rows: [
		row({
			threadId: 'h1',
			sessionTitle: 'Greeting',
			kind: 'healthy',
			fixed: undefined,
			worse: false,
		}),
		row({
			threadId: 'f1',
			history: [
				{ role: 'user', text: 'Hi there' },
				{ role: 'assistant', text: 'Hello, how can I help?' },
			],
			toolCalls: [
				{ tool: 'lookupOrder', input: { id: 1 }, error: 'Order service timed out' },
				{ tool: 'getCustomer', input: { id: 2 }, output: { name: 'Ada', tier: 'gold' } },
			],
		}),
		row({ threadId: 'f2', sessionTitle: 'Refund', fixed: false }),
	],
	...overrides,
});

const runConfigWrite = vi.fn(async <T>(write: () => Promise<T>) => await write());

const renderComponent = createComponentRenderer(AgentTwinPanel, {
	props: { projectId: 'p1', agentId: 'a1', agentName: 'Support bot' },
	global: {
		// The real component is named `DropdownMenu`, so both names need the stub.
		stubs: { N8nDropdownMenu: DropdownStub, DropdownMenu: DropdownStub, ElDrawer: DrawerStub },
		provide: { [AGENT_CONFIG_WRITE_KEY as symbol]: runConfigWrite },
	},
});

const render = (props: Record<string, unknown> = {}) =>
	renderComponent({ props, pinia: createTestingPinia({ stubActions: false }) });

const renderDetails = async () => {
	api.getTwinReport.mockResolvedValue({ report: report() });
	const result = render();
	await flushPromises();
	await userEvent.click(result.getByTestId('agent-twin-view'));
	// The sessions start folded; most details tests look inside them.
	await userEvent.click(result.getByTestId('agent-twin-sessions-toggle'));
	return result;
};

describe('AgentTwinPanel', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe('empty state', () => {
		it('watches for improvements when no check has run', async () => {
			api.getTwinReport.mockResolvedValue({ report: null });
			const { getByTestId, queryByTestId, getByText } = render();
			await flushPromises();

			expect(getByText('agents.builder.twin.empty.title')).toBeInTheDocument();
			expect(getByTestId('agent-twin-empty-line')).toHaveTextContent(
				'agents.builder.twin.empty.watching',
			);
			expect(queryByTestId('agent-twin-empty-meta')).not.toBeInTheDocument();
			expect(queryByTestId('agent-twin-update-card')).not.toBeInTheDocument();
		});

		it('has no manual check button', async () => {
			api.getTwinReport.mockResolvedValue({ report: null });
			const { queryByTestId } = render();
			await flushPromises();

			expect(queryByTestId('agent-twin-check')).not.toBeInTheDocument();
		});

		it('says it is checking while a background check runs', async () => {
			api.getTwinReport.mockResolvedValue({ report: null, checking: true });
			const { getByTestId } = render();
			await flushPromises();

			expect(getByTestId('agent-twin-empty-line')).toHaveTextContent(
				'agents.builder.twin.empty.checking',
			);
			expect(getByTestId('agent-twin-empty-waves')).toHaveAttribute('data-checking');
		});

		it('shows three looping waves and no agent avatar', async () => {
			api.getTwinReport.mockResolvedValue({ report: null });
			const { getByTestId, getAllByTestId } = render();
			await flushPromises();

			const waves = getByTestId('agent-twin-empty-waves');
			expect(waves).not.toHaveAttribute('data-checking');
			expect(waves).toHaveAttribute('aria-hidden', 'true');
			expect(getAllByTestId('agent-twin-empty-wave')).toHaveLength(3);
			expect(
				getByTestId('agent-twin-empty').querySelector(
					'[data-test-id="agent-personalisation-icon-tile"]',
				),
			).toBeNull();
		});

		it('draws each wave as whole periods, so the loop restarts on the same frame', async () => {
			api.getTwinReport.mockResolvedValue({ report: null });
			const { getAllByTestId } = render();
			await flushPromises();

			for (const wave of getAllByTestId('agent-twin-empty-wave')) {
				const path = wave.querySelector('path')?.getAttribute('d') ?? '';
				// Starts and ends on the middle line, at the two edges of the box.
				expect(path).toMatch(/^M0 12 /);
				expect(path).toMatch(/T200 12$/);
			}
		});

		it('adds the last check for a report with nothing to improve', async () => {
			api.getTwinReport.mockResolvedValue({ report: report({ status: 'nothing' }) });
			const { getByTestId } = render();
			await flushPromises();

			expect(getByTestId('agent-twin-empty-meta')).toHaveTextContent(
				'agents.builder.twin.empty.nothing:12',
			);
		});

		it('says the update is in the draft after it was accepted', async () => {
			api.getTwinReport.mockResolvedValue({ report: report({ state: 'accepted' }) });
			const { getByTestId } = render();
			await flushPromises();

			expect(getByTestId('agent-twin-empty-meta')).toHaveTextContent(
				'agents.builder.twin.empty.accepted',
			);
		});

		it('stays empty for a dismissed report', async () => {
			api.getTwinReport.mockResolvedValue({ report: report({ state: 'dismissed' }) });
			const { getByTestId, queryByTestId } = render();
			await flushPromises();

			expect(getByTestId('agent-twin-empty')).toBeInTheDocument();
			expect(queryByTestId('agent-twin-update-card')).not.toBeInTheDocument();
		});

		it('reads nothing for an unsaved agent', async () => {
			render({ agentUnsaved: true });
			await flushPromises();

			expect(api.getTwinReport).not.toHaveBeenCalled();
		});
	});

	describe('improvement tile', () => {
		it('says one improvement is ready above the card, outside it', async () => {
			api.getTwinReport.mockResolvedValue({ report: report() });
			const { getByTestId } = render();
			await flushPromises();

			const ready = getByTestId('agent-twin-update-ready');
			expect(ready).toHaveTextContent('agents.builder.twin.update.ready:1,Support bot');
			expect(getByTestId('agent-twin-update-card')).not.toContainElement(ready);
			expect(
				ready.compareDocumentPosition(getByTestId('agent-twin-update-card')) &
					Node.DOCUMENT_POSITION_FOLLOWING,
			).toBeTruthy();
		});

		it('pluralizes the ready line in English', () => {
			const text = (n: number) =>
				i18n.baseText('agents.builder.twin.update.ready', {
					adjustToNumber: n,
					interpolate: { count: String(n), agentName: 'Support bot' },
				});
			expect(text(1)).toBe('1 improvement is ready for Support bot');
			expect(text(2)).toBe('2 improvements are ready for Support bot');
		});

		it('shows the agent with an up arrow, the title, the summary, a divider and the footer', async () => {
			api.getTwinReport.mockResolvedValue({ report: report() });
			const { getByTestId, queryByTestId } = render();
			await flushPromises();

			const card = getByTestId('agent-twin-update-card');
			expect(getByTestId('agent-twin-update-title')).toHaveTextContent(
				'Your agent can handle failed order lookups better',
			);
			expect(getByTestId('agent-twin-summary')).toHaveTextContent('It now offers a next step.');
			expect(getByTestId('agent-twin-update-badge').querySelector('svg')).not.toBeNull();
			expect(
				card.querySelectorAll('[data-test-id="agent-personalisation-icon-tile"]'),
			).toHaveLength(1);
			expect(queryByTestId('agent-twin-later')).not.toBeInTheDocument();

			const order = [
				'agent-twin-update-title',
				'agent-twin-summary',
				'agent-twin-update-divider',
				'agent-twin-update-tested',
				'agent-twin-update-dismiss',
				'agent-twin-view',
			].map((id) => getByTestId(id));
			order.slice(1).forEach((node, i) => {
				expect(
					order[i].compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING,
				).toBeTruthy();
			});
			expect(getByTestId('agent-twin-update-divider').tagName).toBe('HR');
			expect(getByTestId('agent-twin-view')).toHaveTextContent('agents.builder.twin.update.view');
			expect(getByTestId('agent-twin-update-dismiss')).toHaveTextContent(
				'agents.builder.twin.dismiss',
			);
			expect(queryByTestId('agent-twin-details')).not.toBeInTheDocument();
		});

		it.each([
			// 3 replayed of 12 read: 25%.
			[12, 3, '25'],
			// 3 of 7: 42.86%, rounded.
			[7, 3, '43'],
			// 3 of 1000: 0.3%, never shown as 0%.
			[1000, 3, '1'],
			// More replayed than read: never over 100%.
			[2, 3, '100'],
			[0, 3, '100'],
		])(
			'shows the tested share of %i read sessions with %i replayed as %s%',
			async (checkedConversations, rowCount, percent) => {
				const rows = report().rows.slice(0, rowCount);
				api.getTwinReport.mockResolvedValue({ report: report({ checkedConversations, rows }) });
				const { getByTestId } = render();
				await flushPromises();

				expect(getByTestId('agent-twin-update-tested')).toHaveTextContent(
					`agents.builder.twin.update.tested:${percent}`,
				);
			},
		);

		it('says the tested share in English', () => {
			expect(
				i18n.baseText('agents.builder.twin.update.tested', { interpolate: { percent: '12' } }),
			).toBe('Tested on 12% of recent sessions');
			expect(i18n.baseText('agents.builder.twin.update.view')).toBe('View');
		});

		it.each(['not_now', 'not_a_problem'])('dismisses as %s from the tile', async (reason) => {
			api.getTwinReport.mockResolvedValue({ report: report() });
			api.dismissTwinReport.mockResolvedValue({ report: report({ state: 'dismissed' }) });
			const { getByTestId, queryByTestId } = render();
			await flushPromises();

			await userEvent.click(getByTestId(`dismiss-${reason}`));
			await flushPromises();

			expect(api.dismissTwinReport).toHaveBeenCalledWith(expect.anything(), 'p1', 'a1', reason);
			expect(queryByTestId('agent-twin-update-card')).not.toBeInTheDocument();
		});

		it('disables Dismiss for a read-only agent', async () => {
			api.getTwinReport.mockResolvedValue({ report: report() });
			const { getByTestId } = render({ disabled: true });
			await flushPromises();

			expect(getByTestId('agent-twin-update-dismiss')).toBeDisabled();
			expect(getByTestId('agent-twin-view')).toBeEnabled();
		});

		it('opens the details on View, and goes back', async () => {
			const { getByTestId, queryByTestId } = await renderDetails();

			expect(getByTestId('agent-twin-details')).toBeInTheDocument();
			expect(queryByTestId('agent-twin-update-card')).not.toBeInTheDocument();

			await userEvent.click(getByTestId('agent-twin-back'));
			expect(getByTestId('agent-twin-update-card')).toBeInTheDocument();
		});
	});

	describe('details', () => {
		it('folds the sessions by default and keeps the instruction change open', async () => {
			api.getTwinReport.mockResolvedValue({ report: report() });
			const { getByTestId, queryByTestId, queryAllByTestId } = render();
			await flushPromises();
			await userEvent.click(getByTestId('agent-twin-view'));

			const toggle = getByTestId('agent-twin-sessions-toggle');
			expect(toggle).toHaveAttribute('aria-expanded', 'false');
			expect(toggle).toHaveAttribute('aria-label', 'agents.builder.twin.sessions.show');
			expect(toggle).not.toHaveTextContent(/\S/);
			expect(getByTestId('agent-twin-legend')).toBeInTheDocument();
			expect(queryByTestId('agent-twin-results')).not.toBeInTheDocument();
			expect(queryAllByTestId('agent-twin-segment')).toHaveLength(0);
			expect(queryByTestId('agent-twin-example')).not.toBeInTheDocument();
			expect(queryByTestId('agent-twin-instructions-before')).toBeInTheDocument();

			// Open: the bar takes the place of the legend.
			await userEvent.click(toggle);
			expect(toggle).toHaveAttribute('aria-expanded', 'true');
			expect(toggle).toHaveAttribute('aria-label', 'agents.builder.twin.sessions.hide');
			expect(queryByTestId('agent-twin-legend')).not.toBeInTheDocument();
			expect(queryAllByTestId('agent-twin-segment')).toHaveLength(3);
			expect(getByTestId('agent-twin-example')).toBeInTheDocument();

			await userEvent.click(toggle);
			expect(toggle).toHaveAttribute('aria-expanded', 'false');
			expect(getByTestId('agent-twin-legend')).toBeInTheDocument();
		});

		it('shows only the title, and counts the replayed sessions', async () => {
			const { getByTestId, queryByTestId } = await renderDetails();

			expect(getByTestId('agent-twin-title')).toHaveTextContent(
				'Your agent can handle failed order lookups better',
			);
			expect(queryByTestId('agent-twin-summary')).not.toBeInTheDocument();
			// 3 replayed rows, not the 12 read sessions.
			expect(getByTestId('agent-twin-tested')).toHaveTextContent(
				'agents.builder.twin.details.tested:3',
			);
		});

		it('names every non-zero outcome in the legend, and no skipped part', async () => {
			api.getTwinReport.mockResolvedValue({ report: report({ checkedConversations: 40 }) });
			const { getByTestId, getAllByTestId } = render();
			await flushPromises();
			await userEvent.click(getByTestId('agent-twin-view'));

			expect(
				getAllByTestId('agent-twin-legend-item').map((item) => item.textContent?.trim()),
			).toEqual([
				'agents.builder.twin.legend.fixed:1',
				'agents.builder.twin.legend.notFixed:1',
				'agents.builder.twin.legend.unchanged:1',
			]);
			expect(getByTestId('agent-twin-sessions')).not.toHaveTextContent('skipped');
		});

		it('pluralizes the legend and the tested title in English', () => {
			const text = (key: Parameters<typeof i18n.baseText>[0], n: number) =>
				i18n.baseText(key, { adjustToNumber: n, interpolate: { count: String(n) } });

			expect(text('agents.builder.twin.details.tested', 1)).toBe('Tested on 1 session');
			expect(text('agents.builder.twin.details.tested', 11)).toBe('Tested on 11 sessions');
			expect(text('agents.builder.twin.legend.fixed', 5)).toBe('5 improved');
			expect(text('agents.builder.twin.legend.unchanged', 2)).toBe('2 unchanged');
			expect(text('agents.builder.twin.legend.notFixed', 1)).toBe('1 not improved');
			expect(text('agents.builder.twin.legend.worse', 3)).toBe('3 got worse');
		});

		it('shows an outline back button outside the details', async () => {
			const { getByTestId } = await renderDetails();

			expect(getByTestId('agent-twin-back')).toHaveTextContent('agents.builder.twin.details.back');
			expect(getByTestId('agent-twin-details')).not.toContainElement(
				getByTestId('agent-twin-back'),
			);
		});

		it('shows one segment per replayed session in groups, with no skipped segments', async () => {
			api.getTwinReport.mockResolvedValue({
				report: report({
					checkedConversations: 40,
					rows: [
						...report().rows,
						row({ threadId: 'h2', sessionTitle: 'Billing', kind: 'healthy', worse: true }),
					],
				}),
			});
			const { getByTestId, getAllByTestId } = render();
			await flushPromises();
			await userEvent.click(getByTestId('agent-twin-view'));
			await userEvent.click(getByTestId('agent-twin-sessions-toggle'));

			const segments = getAllByTestId('agent-twin-segment');
			expect(segments.map((segment) => segment.dataset.outcome)).toEqual([
				'fixed',
				'notFixed',
				'worse',
				'unchanged',
			]);
			// Improved, then not improved or worse, then unchanged.
			expect(
				getAllByTestId('agent-twin-bar-group').map((group) =>
					[...group.querySelectorAll<HTMLElement>('[data-outcome]')].map(
						(segment) => segment.dataset.outcome,
					),
				),
			).toEqual([['fixed'], ['notFixed', 'worse'], ['unchanged']]);
			expect(segments[0]).toHaveAttribute(
				'aria-label',
				'agents.builder.twin.results.chip:Order lookup,agents.builder.twin.outcome.fixed',
			);
			expect(segments[0].querySelector('svg')).not.toBeNull();
			expect(getByTestId('agent-twin-sessions')).not.toHaveTextContent('skipped');
		});

		it('selects a session on click and marks it pressed', async () => {
			const { getAllByTestId, getByTestId } = await renderDetails();

			const segments = getAllByTestId('agent-twin-segment');
			expect(segments[0]).toHaveAttribute('aria-pressed', 'true');
			expect(segments[1]).toHaveAttribute('aria-pressed', 'false');

			await userEvent.click(segments[1]);
			expect(segments[1]).toHaveAttribute('aria-pressed', 'true');
			expect(segments[0]).toHaveAttribute('aria-pressed', 'false');
			expect(getByTestId('agent-twin-example')).toHaveTextContent('Refund');
		});

		it('steps to the next session on Next, and wraps to the first', async () => {
			const { getAllByTestId, getByTestId } = await renderDetails();

			const pressed = () =>
				getAllByTestId('agent-twin-segment').findIndex(
					(segment) => segment.getAttribute('aria-pressed') === 'true',
				);
			expect(getByTestId('agent-twin-next')).toHaveTextContent('agents.builder.twin.example.next');

			await userEvent.click(getByTestId('agent-twin-next'));
			expect(pressed()).toBe(1);
			expect(getByTestId('agent-twin-example')).toHaveTextContent('Refund');
			await userEvent.click(getByTestId('agent-twin-next'));
			expect(pressed()).toBe(2);
			expect(getByTestId('agent-twin-example')).toHaveTextContent('Greeting');
			await userEvent.click(getByTestId('agent-twin-next'));
			expect(pressed()).toBe(0);
			expect(getByTestId('agent-twin-example')).toHaveTextContent('Order lookup');
		});

		it.each([
			[0, 'fixed', 'agents.builder.twin.outcome.fixed'],
			[1, 'notFixed', 'agents.builder.twin.outcome.notFixed'],
			[2, 'unchanged', 'agents.builder.twin.outcome.unchanged'],
		])('shows the status badge of segment %i', async (index, outcome, text) => {
			const { getAllByTestId, getByTestId } = await renderDetails();

			await userEvent.click(getAllByTestId('agent-twin-segment')[index]);
			const badge = getByTestId('agent-twin-example-outcome');
			expect(badge).toHaveTextContent(text);
			expect(badge).toHaveAttribute('data-outcome', outcome);
		});

		it('names the statuses in English', () => {
			expect(i18n.baseText('agents.builder.twin.outcome.fixed')).toBe('Improved');
			expect(i18n.baseText('agents.builder.twin.outcome.unchanged')).toBe('Unchanged');
			expect(i18n.baseText('agents.builder.twin.outcome.notFixed')).toBe('Not improved');
			expect(i18n.baseText('agents.builder.twin.outcome.worse')).toBe('Got worse');
		});

		it('shows a worse healthy session with a danger badge', async () => {
			api.getTwinReport.mockResolvedValue({
				report: report({
					rows: [row({ threadId: 'h2', kind: 'healthy', fixed: undefined, worse: true })],
				}),
			});
			const { getByTestId } = render();
			await flushPromises();
			await userEvent.click(getByTestId('agent-twin-view'));
			await userEvent.click(getByTestId('agent-twin-sessions-toggle'));

			expect(getByTestId('agent-twin-example-outcome')).toHaveAttribute('data-outcome', 'worse');
			expect(getByTestId('agent-twin-example-outcome')).toHaveTextContent(
				'agents.builder.twin.outcome.worse',
			);
		});

		it('shows how the check was made in a popover', async () => {
			const { getByTestId, queryByTestId } = await renderDetails();

			const toggle = getByTestId('agent-twin-how-checked-toggle');
			// An icon button next to the heading, named by its label.
			expect(toggle).toHaveAttribute('aria-label', 'agents.builder.twin.howChecked.title');
			expect(toggle).not.toHaveTextContent(/\S/);
			expect(getByTestId('agent-twin-tested').nextElementSibling).toContainElement(toggle);
			expect(queryByTestId('agent-twin-how-checked')).not.toBeInTheDocument();
			await userEvent.click(toggle);
			expect(getByTestId('agent-twin-how-checked').querySelectorAll('li')).toHaveLength(5);
		});

		it('marks the changed words in the replies by default and shows clean text on Full text', async () => {
			const { getByTestId } = await renderDetails();

			const block = getByTestId('agent-twin-example');
			const before = () => getByTestId('agent-twin-example-before');
			const after = () => getByTestId('agent-twin-example-after');
			expect(within(block).getByRole('radio', { checked: true })).toHaveTextContent(
				'agents.builder.twin.compare.changes',
			);
			expect(before().querySelector('del')).toHaveTextContent('cannot help');
			expect(after().querySelector('ins')).toHaveTextContent('can check that order');
			expect(after().querySelector('del')).toBeNull();

			await userEvent.click(
				within(block).getByRole('radio', { name: 'agents.builder.twin.compare.full' }),
			);

			expect(after().querySelector('ins')).toBeNull();
			expect(after()).toHaveTextContent('I can check that order.');
			expect(before()).toHaveTextContent('I cannot help.');
		});

		it("shows the user's message, labelled Message, and no judge reason", async () => {
			const { getByTestId, queryByTestId } = await renderDetails();

			expect(i18n.baseText('agents.builder.twin.compare.userMessage')).toBe('Message');
			// The label comes before the message, and the message comes before the replies.
			expect(
				getByTestId('agent-twin-example-input').compareDocumentPosition(
					getByTestId('agent-twin-example-before'),
				) & Node.DOCUMENT_POSITION_FOLLOWING,
			).toBeTruthy();

			expect(getByTestId('agent-twin-example')).toHaveTextContent(
				'agents.builder.twin.compare.userMessage',
			);
			expect(getByTestId('agent-twin-example-input')).toHaveTextContent('Where is my order?');
			expect(queryByTestId('agent-twin-example-reason')).not.toBeInTheDocument();
			expect(getByTestId('agent-twin-example')).not.toHaveTextContent(
				'The reply offers a next step.',
			);
		});

		it('has no closed sections under the replies', async () => {
			const { queryByTestId } = await renderDetails();

			expect(queryByTestId('agent-twin-history-toggle')).not.toBeInTheDocument();
			expect(queryByTestId('agent-twin-tools-toggle')).not.toBeInTheDocument();
			expect(queryByTestId('agent-twin-why-toggle')).not.toBeInTheDocument();
		});

		it('opens the full session in a side pane and closes it', async () => {
			const { getByTestId, queryByTestId } = await renderDetails();

			expect(queryByTestId('agent-twin-session-pane')).not.toBeInTheDocument();
			await userEvent.click(getByTestId('agent-twin-show-session'));

			expect(getByTestId('agent-twin-show-session')).toHaveTextContent(
				'agents.builder.twin.example.showSession',
			);
			expect(i18n.baseText('agents.builder.twin.example.showSession')).toBe('View session');
			await flushPromises();
			expect(getByTestId('agent-twin-session-pane')).toHaveTextContent('Order lookup');
			expect(getByTestId('session-timeline-stub')).toHaveAttribute('data-thread-id', 'f1');

			await userEvent.click(getByTestId('agent-twin-session-close'));
			expect(queryByTestId('agent-twin-session-pane')).not.toBeInTheDocument();
		});

		it('marks whole changed paragraphs of the instructions, and shows the full text on request', async () => {
			api.getTwinReport.mockResolvedValue({
				report: report({
					currentInstructions: 'Intro.\n\nReturns are free.\n\nSay sorry.\n\nOutro.\n\nEnd.',
					twinInstructions: 'Intro.\n\nReturns are free.\n\nPoint to support.\n\nOutro.\n\nEnd.',
				}),
			});
			const { getByTestId } = render();
			await flushPromises();
			await userEvent.click(getByTestId('agent-twin-view'));
			await userEvent.click(getByTestId('agent-twin-sessions-toggle'));

			const block = getByTestId('agent-twin-instructions');
			const before = () => getByTestId('agent-twin-instructions-before');
			const after = () => getByTestId('agent-twin-instructions-after');
			const blocks = (el: HTMLElement) =>
				[...el.querySelectorAll<HTMLElement>('[data-diff]')].map(
					(node) => `${node.dataset.diff}:${node.textContent?.trim()}`,
				);

			expect(within(block).getByRole('radio', { checked: true })).toHaveTextContent(
				'agents.builder.twin.compare.changes',
			);
			expect(blocks(before())).toEqual([
				'gap:…',
				'equal:Returns are free.',
				'removed:Say sorry.',
				'equal:Outro.',
				'gap:…',
			]);
			expect(blocks(after())).toEqual([
				'gap:…',
				'equal:Returns are free.',
				'added:Point to support.',
				'equal:Outro.',
				'gap:…',
			]);
			expect(block.querySelector('ins, del')).toBeNull();

			await userEvent.click(
				within(block).getByRole('radio', { name: 'agents.builder.twin.compare.full' }),
			);
			expect(after().querySelector('[data-diff]')).toBeNull();
			expect(after()).toHaveTextContent('Intro. Returns are free. Point to support. Outro. End.');
			expect(before()).toHaveTextContent('Intro. Returns are free. Say sorry. Outro. End.');
		});

		it('puts the replies control on the labels row and the instructions control by the heading', async () => {
			const { getByTestId } = await renderDetails();

			expect(getByTestId('agent-twin-example-mode')).toBeInTheDocument();
			expect(getByTestId('agent-twin-instructions-mode')).toBeInTheDocument();
			// The replies control sits after the message, by the After label.
			expect(
				getByTestId('agent-twin-example-input').compareDocumentPosition(
					getByTestId('agent-twin-example-mode'),
				) & Node.DOCUMENT_POSITION_FOLLOWING,
			).toBeTruthy();
			expect(
				getByTestId('agent-twin-instructions-mode').compareDocumentPosition(
					getByTestId('agent-twin-instructions-before'),
				) & Node.DOCUMENT_POSITION_FOLLOWING,
			).toBeTruthy();
		});

		it('names the instruction card', async () => {
			const { getByTestId } = await renderDetails();

			expect(getByTestId('agent-twin-instructions-title')).toHaveTextContent(
				'agents.builder.twin.instructions.title',
			);
			expect(i18n.baseText('agents.builder.twin.instructions.title')).toBe(
				'Suggested instruction change',
			);
		});

		it('keeps the two Changes and Full text controls apart', async () => {
			const { getByTestId } = await renderDetails();

			const example = getByTestId('agent-twin-example');
			const instructions = getByTestId('agent-twin-instructions');
			await userEvent.click(
				within(instructions).getByRole('radio', { name: 'agents.builder.twin.compare.full' }),
			);

			expect(within(example).getByRole('radio', { checked: true })).toHaveTextContent(
				'agents.builder.twin.compare.changes',
			);
			expect(within(instructions).getByRole('radio', { checked: true })).toHaveTextContent(
				'agents.builder.twin.compare.full',
			);
		});

		it('ends with the draft note, Dismiss and Use this version', async () => {
			const { getByTestId } = await renderDetails();

			expect(getByTestId('agent-twin-footer-note')).toHaveTextContent(
				'agents.builder.twin.footer.note',
			);
			expect(getByTestId('agent-twin-dismiss')).toHaveTextContent('agents.builder.twin.dismiss');
			expect(getByTestId('agent-twin-accept')).toHaveTextContent('agents.builder.twin.accept');
			// Use this version comes last, so it is the one primary action.
			expect(
				getByTestId('agent-twin-dismiss').compareDocumentPosition(
					getByTestId('agent-twin-accept'),
				) & Node.DOCUMENT_POSITION_FOLLOWING,
			).toBeTruthy();
			expect(i18n.baseText('agents.builder.twin.footer.note')).toBe(
				'Adds the change to your draft. Publish to use it.',
			);
		});

		it('hides the instructions block when the update has no instructions', async () => {
			api.getTwinReport.mockResolvedValue({ report: report({ twinInstructions: null }) });
			const { getByTestId, queryByTestId } = render();
			await flushPromises();
			await userEvent.click(getByTestId('agent-twin-view'));
			await userEvent.click(getByTestId('agent-twin-sessions-toggle'));

			expect(queryByTestId('agent-twin-instructions')).not.toBeInTheDocument();
		});

		it('accepts through the builder config write, then shows the accepted line', async () => {
			api.acceptTwinReport.mockResolvedValue({ report: report({ state: 'accepted' }) });
			const { getByTestId, queryByTestId } = await renderDetails();

			await userEvent.click(getByTestId('agent-twin-accept'));
			await flushPromises();

			expect(runConfigWrite).toHaveBeenCalledTimes(1);
			expect(api.acceptTwinReport).toHaveBeenCalledWith(expect.anything(), 'p1', 'a1');
			expect(queryByTestId('agent-twin-details')).not.toBeInTheDocument();
			expect(getByTestId('agent-twin-empty-meta')).toHaveTextContent(
				'agents.builder.twin.empty.accepted',
			);
		});

		it('dismisses with the chosen reason', async () => {
			api.dismissTwinReport.mockResolvedValue({ report: report({ state: 'dismissed' }) });
			const { getByTestId, queryByTestId } = await renderDetails();

			await userEvent.click(getByTestId('dismiss-not_a_problem'));
			await flushPromises();

			expect(api.dismissTwinReport).toHaveBeenCalledWith(
				expect.anything(),
				'p1',
				'a1',
				'not_a_problem',
			);
			expect(queryByTestId('agent-twin-details')).not.toBeInTheDocument();
			expect(getByTestId('agent-twin-empty')).toBeInTheDocument();
		});

		it('shows an error when accepting fails', async () => {
			api.acceptTwinReport.mockRejectedValue(new Error('boom'));
			const { getByTestId } = await renderDetails();

			await userEvent.click(getByTestId('agent-twin-accept'));
			await flushPromises();

			expect(showError).toHaveBeenCalledWith(expect.any(Error), 'agents.builder.twin.acceptError');
			expect(getByTestId('agent-twin-details')).toBeInTheDocument();
		});
	});
});

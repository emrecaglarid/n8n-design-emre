import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { configure, fireEvent } from '@testing-library/vue';
import { createTestingPinia } from '@pinia/testing';
import { flushPromises } from '@vue/test-utils';
import { ref } from 'vue';
import type { AgentTwinReport } from '@n8n/api-types';

import { createComponentRenderer } from '@/__tests__/render';
import { AGENT_TWIN_REPORT_POLL_INTERVAL } from '@/app/constants/durations';
import { useAgentTwinStore } from '../agentTwin.store';
import AgentTwinPill from '../components/AgentTwinPill.vue';

configure({ testIdAttribute: 'data-testid' });

const api = vi.hoisted(() => ({
	getTwinReport: vi.fn(),
	acceptTwinReport: vi.fn(),
	dismissTwinReport: vi.fn(),
}));
vi.mock('../agentEvals.api', () => api);

const evalsFlag = ref(true);
vi.mock('@/features/ai/evaluation.ee/composables/useAgentEvalsFlag', () => ({
	useAgentEvalsFlag: () => evalsFlag,
}));

const report = (overrides: Partial<AgentTwinReport> = {}): AgentTwinReport => ({
	agentId: 'a1',
	createdAt: '2026-11-16T00:00:00.000Z',
	status: 'better',
	state: 'open',
	checkedConversations: 12,
	title: 'Title',
	summary: 'Summary',
	rule: null,
	suggestion: 'Suggestion',
	currentInstructions: null,
	twinInstructions: null,
	flaggedCount: 1,
	fixedCount: 1,
	healthyCount: 0,
	healthyLosses: 0,
	rows: [],
	...overrides,
});

const renderComponent = createComponentRenderer(AgentTwinPill, {
	props: { projectId: 'p1', agentId: 'a1' },
});

const render = (props: Record<string, unknown> = {}) =>
	renderComponent({ props, pinia: createTestingPinia({ stubActions: false }) });

let visibility: DocumentVisibilityState = 'visible';
const setVisibility = (state: DocumentVisibilityState) => {
	visibility = state;
	document.dispatchEvent(new Event('visibilitychange'));
};

describe('AgentTwinPill', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		evalsFlag.value = true;
		visibility = 'visible';
		Object.defineProperty(document, 'visibilityState', {
			configurable: true,
			get: () => visibility,
		});
	});

	it('shows for an open better report and opens the details on click', async () => {
		api.getTwinReport.mockResolvedValue({ report: report() });
		const { getByTestId, emitted } = render();
		await flushPromises();

		expect(api.getTwinReport).toHaveBeenCalledWith(expect.anything(), 'p1', 'a1');
		expect(getByTestId('agent-twin-pill')).toHaveTextContent('Improvement ready');

		await fireEvent.click(getByTestId('agent-twin-pill'));
		expect(emitted()).toHaveProperty('open');
		expect(useAgentTwinStore().detailsOpenByAgentId.a1).toBe(true);
	});

	it('is an outline button at the default size, like Publish', async () => {
		api.getTwinReport.mockResolvedValue({ report: report() });
		const { getByTestId } = render();
		await flushPromises();

		const pill = getByTestId('agent-twin-pill');
		expect(pill.className).toMatch(/outline/);
		expect(pill.className).toMatch(/medium/);
		expect(pill.className).not.toMatch(/subtle/);
		expect(pill.querySelector('[class*="indicator"], [class*="dot"]')).toBeNull();
	});

	it.each([
		['no report', null],
		['status nothing', report({ status: 'nothing' })],
		['an accepted report', report({ state: 'accepted' })],
		['a dismissed report', report({ state: 'dismissed' })],
	])('stays hidden for %s', async (_, value) => {
		api.getTwinReport.mockResolvedValue({ report: value });
		const { queryByTestId } = render();
		await flushPromises();

		expect(queryByTestId('agent-twin-pill')).not.toBeInTheDocument();
	});

	it('stays hidden and fetches nothing while the evals flag is off', async () => {
		evalsFlag.value = false;
		api.getTwinReport.mockResolvedValue({ report: report() });
		const { queryByTestId } = render();
		await flushPromises();

		expect(api.getTwinReport).not.toHaveBeenCalled();
		expect(queryByTestId('agent-twin-pill')).not.toBeInTheDocument();
	});

	it('fetches nothing for an unsaved agent', async () => {
		render({ agentUnsaved: true });
		await flushPromises();

		expect(api.getTwinReport).not.toHaveBeenCalled();
	});

	describe('background updates', () => {
		beforeEach(() => {
			vi.useFakeTimers();
		});

		afterEach(() => {
			vi.useRealTimers();
		});

		it('reads the report on an interval and shows the pill once an update is ready', async () => {
			api.getTwinReport.mockResolvedValue({ report: null, checking: true });
			const { queryByTestId } = render();
			await flushPromises();

			expect(api.getTwinReport).toHaveBeenCalledTimes(1);
			expect(useAgentTwinStore().checkingByAgentId.a1).toBe(true);
			expect(queryByTestId('agent-twin-pill')).not.toBeInTheDocument();

			api.getTwinReport.mockResolvedValue({ report: report(), checking: false });
			await vi.advanceTimersByTimeAsync(AGENT_TWIN_REPORT_POLL_INTERVAL);

			expect(api.getTwinReport).toHaveBeenCalledTimes(2);
			expect(useAgentTwinStore().checkingByAgentId.a1).toBe(false);
			expect(queryByTestId('agent-twin-pill')).toBeInTheDocument();
		});

		it('pauses while the page is hidden and reads again when it comes back', async () => {
			api.getTwinReport.mockResolvedValue({ report: null });
			render();
			await flushPromises();
			expect(api.getTwinReport).toHaveBeenCalledTimes(1);

			setVisibility('hidden');
			await vi.advanceTimersByTimeAsync(AGENT_TWIN_REPORT_POLL_INTERVAL * 3);
			expect(api.getTwinReport).toHaveBeenCalledTimes(1);

			setVisibility('visible');
			await vi.advanceTimersByTimeAsync(0);
			expect(api.getTwinReport).toHaveBeenCalledTimes(2);

			await vi.advanceTimersByTimeAsync(AGENT_TWIN_REPORT_POLL_INTERVAL);
			expect(api.getTwinReport).toHaveBeenCalledTimes(3);
		});

		it('stops on unmount', async () => {
			api.getTwinReport.mockResolvedValue({ report: null });
			const { unmount } = render();
			await flushPromises();
			expect(api.getTwinReport).toHaveBeenCalledTimes(1);

			unmount();
			await vi.advanceTimersByTimeAsync(AGENT_TWIN_REPORT_POLL_INTERVAL * 3);
			expect(api.getTwinReport).toHaveBeenCalledTimes(1);
		});

		it('keeps polling after a failed read', async () => {
			api.getTwinReport.mockRejectedValueOnce(new Error('offline'));
			api.getTwinReport.mockResolvedValue({ report: null });
			render();
			await flushPromises();

			await vi.advanceTimersByTimeAsync(AGENT_TWIN_REPORT_POLL_INTERVAL);
			expect(api.getTwinReport).toHaveBeenCalledTimes(2);
		});
	});
});

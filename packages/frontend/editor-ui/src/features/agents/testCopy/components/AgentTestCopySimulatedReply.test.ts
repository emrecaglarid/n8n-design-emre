import type { AgentTestChange } from '@n8n/api-types';
import { createTestingPinia } from '@pinia/testing';
import { describe, expect, it, vi } from 'vitest';

import { createComponentRenderer } from '@/__tests__/render';

import AgentTestCopySimulatedReply from './AgentTestCopySimulatedReply.vue';

vi.mock('./AgentTestCopyAppIcon.vue', () => ({
	default: { template: '<span data-testid="app-icon" />' },
}));

const renderComponent = createComponentRenderer(AgentTestCopySimulatedReply, {
	slots: { default: '<p>I emailed Maya</p>' },
});

const email: AgentTestChange = {
	id: 'email',
	app: 'Gmail',
	appKey: 'gmail',
	kind: 'email',
	status: 'notSent',
	title: 'Email to maja.k@mail.test',
	createdAt: '2026-11-16T10:00:00.000Z',
	email: { to: ['maja.k@mail.test'], subject: 'Your order', body: 'Hi Maja' },
};

describe('AgentTestCopySimulatedReply', () => {
	it('frames the reply and its held actions in one container', () => {
		const { container, getByText } = renderComponent({
			props: { framed: true, changes: [email] },
			pinia: createTestingPinia(),
		});

		const frame = container.querySelector('[data-testid="agent-test-copy-simulated-reply"]');
		expect(frame).toHaveTextContent('Simulated reply');
		expect(frame).toHaveTextContent('I emailed Maya');
		expect(frame).toHaveTextContent('Send email to maja.k@mail.test');
		expect(getByText('Run 1 action')).toBeInTheDocument();
	});

	it('says what the agent would post in a Slack session', () => {
		const { getByText } = renderComponent({
			props: { framed: true, slack: true },
			pinia: createTestingPinia(),
		});

		expect(getByText('Agent would post')).toBeInTheDocument();
	});

	it('renders the reply as is when not framed', () => {
		const { container, getByText } = renderComponent({
			props: { framed: false },
			pinia: createTestingPinia(),
		});

		expect(container.querySelector('[data-testid="agent-test-copy-simulated-reply"]')).toBeNull();
		expect(getByText('I emailed Maya')).toBeInTheDocument();
	});
});

import type { AgentTestChange } from '@n8n/api-types';
import { createTestingPinia } from '@pinia/testing';
import { describe, expect, it, vi } from 'vitest';

import { createComponentRenderer } from '@/__tests__/render';

import AgentTestCopySimulatedReply from './AgentTestCopySimulatedReply.vue';

vi.mock('./AgentTestCopyAppIcon.vue', () => ({
	default: { template: '<span data-testid="app-icon" />' },
}));
vi.mock('../../components/AgentPersonalisationIcon.vue', () => ({
	default: { template: '<span data-testid="agent-avatar" />' },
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

const pinia = () =>
	createTestingPinia({
		initialState: {
			agentTestCopy: {
				firstMessageText: 'Where is my order?',
			},
		},
	});

describe('AgentTestCopySimulatedReply', () => {
	it('holds the message and the held actions in one list under the on-hold header', () => {
		const { container, getByText } = renderComponent({
			props: { framed: true, changes: [email], replyText: 'I emailed Maya' },
			pinia: pinia(),
		});

		const frame = container.querySelector('[data-testid="agent-test-copy-simulated-reply"]');
		expect(frame).toHaveTextContent('1 action on hold');
		expect(frame).toHaveTextContent('Reply');
		expect(frame).toHaveTextContent('I emailed Maya');
		expect(frame).toHaveTextContent('Would send an email to maja.k@mail.test');
		expect(getByText('Run 1 action')).toBeInTheDocument();
	});

	it('names the post in a Slack session', () => {
		const { getByText } = renderComponent({
			props: { framed: true, slackChannel: '#support', replyText: 'Checked it' },
			pinia: pinia(),
		});

		expect(getByText('Would post in #support')).toBeInTheDocument();
		// No held actions: the header has no count.
		expect(getByText('On hold')).toBeInTheDocument();
	});

	it('renders the reply as is when not framed', () => {
		const { container, getByText } = renderComponent({
			props: { framed: false },
			pinia: pinia(),
		});

		expect(container.querySelector('[data-testid="agent-test-copy-simulated-reply"]')).toBeNull();
		expect(getByText('I emailed Maya')).toBeInTheDocument();
	});
});

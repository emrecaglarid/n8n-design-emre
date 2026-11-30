import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { createComponentRenderer } from '@/__tests__/render';

import AgentTestCopyThreadNote from './AgentTestCopyThreadNote.vue';

vi.mock('./AgentTestCopyAppIcon.vue', () => ({
	default: { template: '<span data-testid="app-icon" />' },
}));
vi.mock('./AgentTestCopyOpenInChat.vue', () => ({
	default: { template: '<button data-testid="open-in-chat">Open in n8n Chat</button>' },
}));

const storeState = vi.hoisted(() => ({ changes: [] as Array<{ appliedAt?: string }> }));
vi.mock('../testCopy.store', () => ({
	useOptionalAgentTestCopyStore: () => storeState,
}));

const renderComponent = createComponentRenderer(AgentTestCopyThreadNote);

describe('AgentTestCopyThreadNote', () => {
	it('opens the thread with the channel and what happens in it', () => {
		const { getByText } = renderComponent({ props: { label: '#support', sessionId: 'session-1' } });

		expect(getByText('#support')).toBeTruthy();
		expect(getByText('Simulated')).toBeTruthy();
		expect(
			getByText(
				'This plays out like a #support thread. New actions stay on hold until you run them.',
			),
		).toBeTruthy();
	});

	it('explains the test and offers n8n Chat from the flask capsule', async () => {
		const { container, findByText } = renderComponent({
			props: { label: '#support', sessionId: 'session-1' },
		});

		const trigger = container.querySelector<HTMLElement>(
			'[data-testid="agent-test-copy-thread-trigger"]',
		);
		await userEvent.click(trigger as HTMLElement);
		expect(
			await findByText(
				'This is a test that plays out as if it happened in #support. Your agent reads your apps for real. New actions stay on hold until you run them.',
			),
		).toBeTruthy();
		expect(
			await findByText('To try your agent without holding any actions, open it in n8n Chat.'),
		).toBeTruthy();
		expect(await findByText('Open in n8n Chat')).toBeTruthy();
	});

	it('keeps saying how many actions were sent after a real run', () => {
		storeState.changes = [
			{ appliedAt: '2026-11-23T10:00:00.000Z' },
			{},
			{ appliedAt: '2026-11-23T10:00:01.000Z' },
		];
		const { getByText } = renderComponent({ props: { label: '#support', sessionId: 'session-1' } });

		expect(getByText('2 actions sent to your apps')).toBeTruthy();
		storeState.changes = [];
	});
});

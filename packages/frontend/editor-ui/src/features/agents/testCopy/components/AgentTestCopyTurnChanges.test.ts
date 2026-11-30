import type { AgentTestChange } from '@n8n/api-types';
import { createTestingPinia } from '@pinia/testing';
import { waitFor } from '@testing-library/vue';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { createComponentRenderer } from '@/__tests__/render';

import { useAgentTestCopyStore } from '../testCopy.store';
import AgentTestCopyTurnChanges from './AgentTestCopyTurnChanges.vue';

vi.mock('./AgentTestCopyAppIcon.vue', () => ({
	default: { template: '<span data-testid="app-icon" />' },
}));

const renderComponent = createComponentRenderer(AgentTestCopyTurnChanges);

const changes: AgentTestChange[] = [
	{
		id: 'email',
		toolCallId: 'call-1',
		app: 'Gmail',
		appKey: 'gmail',
		kind: 'email',
		status: 'notSent',
		title: 'Email to maja.k@mail.test',
		createdAt: '2026-11-16T10:00:00.000Z',
		email: { to: ['maja.k@mail.test'], subject: 'Your order #1006', body: 'Hi Maja' },
	},
	{
		id: 'message-1',
		toolCallId: 'call-2',
		app: 'Slack',
		appKey: 'slack',
		kind: 'message',
		status: 'notSent',
		title: 'Message in #support',
		createdAt: '2026-11-16T10:01:00.000Z',
		message: { channel: 'support', text: 'Late order' },
	},
	{
		id: 'message-2',
		app: 'Slack',
		appKey: 'slack',
		kind: 'message',
		status: 'notSent',
		title: 'Reply in #support',
		createdAt: '2026-11-16T10:02:00.000Z',
		message: { channel: 'support', text: 'Checked it', inThread: true },
	},
];

describe('AgentTestCopyTurnChanges', () => {
	it('lists each held action as a row that says what the agent would do', async () => {
		const { getByText, findByText, queryByText } = renderComponent({
			props: { changes },
			pinia: createTestingPinia(),
		});

		expect(getByText('Would send an email to maja.k@mail.test')).toBeInTheDocument();
		expect(getByText('Would post in #support')).toBeInTheDocument();
		expect(getByText('Would reply in the #support thread')).toBeInTheDocument();
		expect(getByText('Run 3 actions')).toBeInTheDocument();
		expect(queryByText('To maja.k@mail.test')).toBeNull();

		await userEvent.click(getByText('Would send an email to maja.k@mail.test'));

		expect(await findByText('To maja.k@mail.test')).toBeInTheDocument();
		expect(getByText('Your order #1006')).toBeInTheDocument();
		expect(queryByText('Held in test')).toBeNull();
	});

	it('opens the message row first and keeps one row open at a time', async () => {
		const { getByText, queryByText } = renderComponent({
			props: { changes, messageLabel: 'Would reply to Maja' },
			slots: { message: '<p>It ships Friday</p>' },
			pinia: createTestingPinia(),
		});

		expect(getByText('Would reply to Maja')).toBeInTheDocument();
		expect(getByText('It ships Friday')).toBeInTheDocument();

		await userEvent.click(getByText('Would send an email to maja.k@mail.test'));

		// The closing row animates out, so it leaves the DOM a moment later.
		await waitFor(() => expect(queryByText('It ships Friday')).toBeNull());
		expect(getByText('To maja.k@mail.test')).toBeInTheDocument();

		await userEvent.click(getByText('Would reply to Maja'));

		expect(getByText('It ships Friday')).toBeInTheDocument();
		await waitFor(() => expect(queryByText('To maja.k@mail.test')).toBeNull());
	});

	it('does not list a held post that is the message itself', () => {
		const { queryByText, getByText } = renderComponent({
			props: {
				changes,
				messageLabel: 'Would post in #support',
				messageText: 'Checked it',
				messageIsPost: true,
			},
			pinia: createTestingPinia(),
		});

		expect(queryByText('Would reply in the #support thread')).toBeNull();
		expect(getByText('Would also post in #support')).toBeInTheDocument();
		// The run count still covers every held action.
		expect(getByText('Run 3 actions')).toBeInTheDocument();
	});

	it('makes the changes of the turn after the builder confirms', async () => {
		const pinia = createTestingPinia();
		const store = useAgentTestCopyStore(pinia);
		const { getByText, getAllByText, findByText, findAllByText } = renderComponent({
			props: { changes },
			pinia,
		});

		await userEvent.click(getByText('Run 3 actions'));

		expect(await findByText('Run these actions for real?')).toBeInTheDocument();
		expect(getByText('Send email')).toBeInTheDocument();
		expect(getByText('maja.k@mail.test, Your order #1006')).toBeInTheDocument();
		expect(getByText('Post message')).toBeInTheDocument();
		expect(getByText('Reply in thread')).toBeInTheDocument();
		expect(getAllByText('#support')).toHaveLength(2);
		expect(store.applyChanges).not.toHaveBeenCalled();

		// The modal's confirm button has the same label as the button that opened it.
		const runButtons = await findAllByText('Run 3 actions');
		await userEvent.click(runButtons[runButtons.length - 1]);

		expect(store.applyChanges).toHaveBeenCalledTimes(1);
		expect(store.applyChanges).toHaveBeenCalledWith(['email', 'message-1', 'message-2']);
	});

	it('runs a single held action in one click, without the dialog', async () => {
		const pinia = createTestingPinia();
		const store = useAgentTestCopyStore(pinia);
		const { getByText, queryByText } = renderComponent({
			props: { changes: [changes[0]] },
			pinia,
		});

		await userEvent.click(getByText('Run 1 action'));

		expect(store.applyChanges).toHaveBeenCalledWith(['email']);
		expect(queryByText('Run these actions for real?')).toBeNull();
	});

	it('says the changes were made when every change went through', async () => {
		const applied = changes.map((change) => ({
			...change,
			appliedAt: '2026-11-17T10:05:00.000Z',
		}));
		const { findByText, queryByText } = renderComponent({
			props: { changes: applied },
			pinia: createTestingPinia(),
		});

		expect(await findByText(/^Done in your real apps at/)).toBeInTheDocument();
		expect(queryByText('Run 3 actions')).toBeNull();
	});

	it('says how many went through after a partial run', async () => {
		const pinia = createTestingPinia();
		const store = useAgentTestCopyStore(pinia);
		Object.assign(store, { applyErrors: { 'message-2': 'Channel not found' } });
		const applied = changes.map((change) => ({
			...change,
			appliedAt: '2026-11-17T10:05:00.000Z',
		}));
		const { findByText, queryByText } = renderComponent({
			props: { changes: [applied[0], applied[1], changes[2]] },
			pinia,
		});

		expect(
			await findByText("2 of 3 actions went through. The others didn't, and nothing was retried."),
		).toBeInTheDocument();
		expect(queryByText('Keep going in n8n Chat')).toBeNull();
	});
});

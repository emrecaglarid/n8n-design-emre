import type { AgentTestChange } from '@n8n/api-types';
import { createTestingPinia } from '@pinia/testing';
import { describe, expect, it, vi } from 'vitest';

import { createComponentRenderer } from '@/__tests__/render';

import AgentTestCopyApplyModal from './AgentTestCopyApplyModal.vue';

vi.mock('./AgentTestCopyAppIcon.vue', () => ({
	default: { template: '<span data-testid="app-icon" />' },
}));

const renderComponent = createComponentRenderer(AgentTestCopyApplyModal);

function change(index: number, fields: Partial<AgentTestChange>): AgentTestChange {
	return {
		id: `change-${index}`,
		app: 'Gmail',
		appKey: 'gmail',
		kind: 'other',
		status: 'notSent',
		title: `Change ${index}`,
		createdAt: new Date(Date.UTC(2026, 10, 23, 10, index)).toISOString(),
		...fields,
	};
}

const fourKinds: AgentTestChange[] = [
	change(0, {
		kind: 'email',
		email: { to: ['maja.k@mail.test'], subject: 'Update on order #1006', body: 'Hi' },
	}),
	change(1, {
		app: 'Slack',
		appKey: 'slack',
		kind: 'message',
		message: { channel: 'support', text: 'Late' },
	}),
	change(2, {
		app: 'Google Sheets',
		appKey: 'googleSheets',
		kind: 'row',
		status: 'notSaved',
		row: { sheet: 'Support log', columns: [], values: [], contextRows: [] },
	}),
	change(3, {
		app: 'HubSpot',
		appKey: 'hubspot',
		kind: 'record',
		status: 'notSaved',
		record: { object: 'Contact', label: 'Maja Kowalski', fields: [] },
	}),
];

describe('AgentTestCopyApplyModal', () => {
	it('shows each action as a short title and its target', async () => {
		const { findByText, getByText } = renderComponent({
			props: { open: true, changes: fourKinds, applying: false },
			pinia: createTestingPinia(),
		});

		expect(await findByText('Send email')).toBeInTheDocument();
		expect(getByText('maja.k@mail.test, Update on order #1006')).toBeInTheDocument();
		expect(getByText('Post message')).toBeInTheDocument();
		expect(getByText('#support')).toBeInTheDocument();
		expect(getByText('Add row')).toBeInTheDocument();
		expect(getByText('Support log')).toBeInTheDocument();
		expect(getByText('Update contact')).toBeInTheDocument();
		expect(getByText('Maja Kowalski')).toBeInTheDocument();
		expect(getByText('Run 4 actions')).toBeInTheDocument();
	});

	it('lists every action when there are many', async () => {
		const many = Array.from({ length: 12 }, (_, index) => ({
			...fourKinds[index % 4],
			id: `change-${index}`,
		}));
		const { findByText } = renderComponent({
			props: { open: true, changes: many, applying: false },
			pinia: createTestingPinia(),
		});

		expect(await findByText('Run 12 actions')).toBeInTheDocument();
		const list = document.querySelector('[data-testid="agent-test-copy-apply-list"]');
		expect(list?.querySelectorAll('li')).toHaveLength(12);
	});
});

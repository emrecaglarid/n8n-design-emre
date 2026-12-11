import { computed, nextTick, ref } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useAgentBuilderMainTabs } from './useAgentBuilderMainTabs';
import { EXECUTIONS_SECTION_KEY } from '../constants';

const route = { query: {} as Record<string, string | undefined> };
const replace = vi.fn(async (to: { query: Record<string, string | undefined> }) => {
	// Mirror the router: `replace` is what makes the query the source of truth,
	// so the composable's own watcher has to see the new value.
	route.query = to.query;
	await nextTick();
});

vi.mock('vue-router', () => ({
	useRoute: () => route,
	useRouter: () => ({ replace }),
}));

vi.mock('@n8n/i18n', async (importOriginal) => ({
	...(await importOriginal()),
	useI18n: () => ({ baseText: (key: string) => `mocked-${key}` }),
}));

const setup = () => useAgentBuilderMainTabs({ executionsCount: computed(() => 0) });

const tabValues = () => setup().mainTabOptions.value.map((tab) => tab.value);

describe('useAgentBuilderMainTabs', () => {
	beforeEach(() => {
		route.query = {};
		replace.mockClear();
	});

	it('updates the sessions warning icon when the failure state changes', () => {
		const failedSessionCount = ref(0);
		const { mainTabOptions } = useAgentBuilderMainTabs({
			executionsCount: computed(() => 0),
			failedSessionCount: computed(() => failedSessionCount.value),
		});

		expect(mainTabOptions.value.find((tab) => tab.value === 'sessions')?.icon).toBeUndefined();

		failedSessionCount.value = 2;
		expect(mainTabOptions.value.find((tab) => tab.value === 'sessions')?.icon).toBe('circle-alert');
		expect(mainTabOptions.value.find((tab) => tab.value === 'sessions')?.tooltip).toBe(
			'mocked-agentSessions.flagCard.title',
		);

		failedSessionCount.value = 0;
		expect(mainTabOptions.value.find((tab) => tab.value === 'sessions')?.icon).toBeUndefined();
	});

	describe('quality tab', () => {
		it('places the Quality tab before Settings', () => {
			expect(tabValues()).toEqual(['agent', 'knowledge', 'sessions', 'quality', 'settings']);
		});

		it('round-trips quality through the query param, and closes an open comparison', async () => {
			route.query = { section: 'quality', comparison: 'cmp-1' };
			const { activeMainTab } = setup();

			activeMainTab.value = 'settings';
			await nextTick();

			expect(replace).toHaveBeenCalledWith({
				query: { section: 'settings', comparison: undefined },
			});
			expect(activeMainTab.value).toBe('settings');
		});

		it('opens Quality for an old evals deep link', () => {
			route.query = { section: 'evals' };

			expect(setup().activeMainTab.value).toBe('quality');
		});

		it('selects the sessions tab from its own deep link', () => {
			route.query = { section: EXECUTIONS_SECTION_KEY };

			expect(setup().activeMainTab.value).toBe('sessions');
		});
	});
});

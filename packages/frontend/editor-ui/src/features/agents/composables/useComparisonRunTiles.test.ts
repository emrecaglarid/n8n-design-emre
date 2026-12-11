import type { ModelComparisonReport } from '@n8n/api-types';
import { flushPromises } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { effectScope, ref } from 'vue';

import type { ThreadDetail } from './useAgentThreadsApi';
import { plainReason, sessionSteps, useComparisonRunTiles } from './useComparisonRunTiles';

vi.mock('@n8n/i18n', () => ({
	useI18n: () => ({
		baseText: (key: string, options?: { interpolate?: Record<string, unknown> }) =>
			options?.interpolate ? `${key}:${JSON.stringify(options.interpolate)}` : key,
	}),
}));

const detail = (): ThreadDetail =>
	({
		thread: {},
		executions: [
			{
				userMessage: 'Is the 524 known?',
				timeline: [
					{ type: 'tool-call', name: 'openai.tool_search' },
					{ type: 'tool-call', name: 'Linear_list_issues' },
					{ type: 'text', content: '**Yes**, it is CET-221.\n\nMore detail.' },
				],
			},
		],
	}) as unknown as ThreadDetail;

const report = (overrides: Partial<ModelComparisonReport> = {}): ModelComparisonReport =>
	({
		status: 'completed',
		models: [
			{ modelKey: 'terra', model: 'openai/gpt-6.1-terra' },
			{ modelKey: 'mini', model: 'openai/gpt-5.4-mini' },
		],
		cases: [
			{
				originalThreadId: 'case-1',
				caseTitle: 'Webhooks time out',
				byModel: {
					terra: [
						{
							runId: 'r1',
							repeatIndex: 0,
							status: 'completed',
							verdict: 'achieved',
							sessionId: 's1',
						},
					],
					mini: [
						{
							runId: 'r2',
							repeatIndex: 0,
							status: 'completed',
							verdict: 'not_achieved',
							sessionId: 's2',
						},
					],
				},
			},
		],
		...overrides,
	}) as unknown as ModelComparisonReport;

describe('plainReason', () => {
	it('keeps the first line without markdown marks', () => {
		expect(plainReason('## **Yes**, it is known\nmore')).toBe('Yes, it is known');
	});
});

describe('sessionSteps', () => {
	it('lists user messages, named tool calls and replies, and leaves out internal tools', () => {
		expect(sessionSteps(detail(), (tool) => `Used ${tool}`)).toEqual([
			{ role: 'user', kind: 'user', text: 'Is the 524 known?', step: 0 },
			{ role: 'agent', kind: 'tool', text: 'Used Linear list issues', step: 1 },
			{ role: 'agent', kind: 'agent', text: 'Yes, it is CET-221.', step: 2 },
		]);
	});
});

describe('useComparisonRunTiles', () => {
	it('shows a finished comparison as ended columns, with the verdict and the last reply of each model', async () => {
		const load = vi.fn(async () => detail());
		const scope = effectScope();
		const { tiles, settled } = scope.run(() => useComparisonRunTiles(ref(report()), load))!;
		await flushPromises();

		expect(load).toHaveBeenCalledWith('s1');
		const [tile] = tiles.value;
		expect(tile).toMatchObject({ phase: 'ended', title: 'Webhooks time out', same: false });
		expect(tile.lines.map((line) => [line.id, line.kind, line.text, line.label])).toEqual([
			['terra', 'achieved', 'Yes, it is CET-221.', 'gpt-6.1-terra'],
			['mini', 'not_achieved', 'Yes, it is CET-221.', 'gpt-5.4-mini'],
		]);
		expect(tile.sessionByLine).toEqual({ terra: 's1', mini: 's2' });
		expect(settled.value).toBe(true);
		scope.stop();
	});

	it('checks a watched row before its verdicts land, then holds back the numbers until all is done', async () => {
		vi.useFakeTimers();
		const running = report({
			status: 'running',
			cases: [
				{
					originalThreadId: 'case-1',
					caseTitle: 'Webhooks time out',
					byModel: {
						terra: [
							{ runId: 'r1', repeatIndex: 0, status: 'running', verdict: null, sessionId: null },
						],
						mini: [
							{ runId: 'r2', repeatIndex: 0, status: 'running', verdict: null, sessionId: null },
						],
					},
				},
			],
		});
		const value = ref(running);
		const scope = effectScope();
		const { tiles, settled } = scope.run(() =>
			useComparisonRunTiles(
				value,
				vi.fn(async () => ({ thread: {}, executions: [] }) as unknown as ThreadDetail),
			),
		)!;
		value.value = report();
		await flushPromises();

		expect(tiles.value[0].phase).toBe('checking');
		expect(settled.value).toBe(false);
		vi.advanceTimersByTime(700);
		expect(tiles.value[0].phase).toBe('done');
		expect(tiles.value[0].animate).toBe(true);
		expect(settled.value).toBe(true);
		scope.stop();
		vi.useRealTimers();
	});

	it('shows only the models that it is given', async () => {
		const scope = effectScope();
		const { tiles } = scope.run(() =>
			useComparisonRunTiles(
				ref(report()),
				vi.fn(async () => detail()),
				ref(['terra']),
			),
		)!;
		await flushPromises();

		expect(tiles.value[0].lines.map((line) => line.id)).toEqual(['terra']);
		scope.stop();
	});

	it('shows a running run as thinking and a queued one as waiting', () => {
		const running = report({
			status: 'running',
			cases: [
				{
					originalThreadId: 'case-1',
					caseTitle: 'Webhooks time out',
					byModel: {
						terra: [
							{ runId: 'r1', repeatIndex: 0, status: 'running', verdict: null, sessionId: null },
						],
						mini: [
							{ runId: 'r2', repeatIndex: 0, status: 'queued', verdict: null, sessionId: null },
						],
					},
				},
			],
		});
		const scope = effectScope();
		const { tiles } = scope.run(() => useComparisonRunTiles(ref(running), vi.fn()))!;

		const [tile] = tiles.value;
		expect(tile.phase).toBe('running');
		expect(tile.startedAt).toEqual(expect.any(Number));
		expect(tile.lines.map((line) => [line.id, line.kind, line.text])).toEqual([
			['user', 'user', 'Webhooks time out'],
			['terra', 'thinking', 'agentRunTile.line.thinking'],
			['mini', 'waiting', 'agentRunTile.line.waiting'],
		]);
		scope.stop();
	});
});

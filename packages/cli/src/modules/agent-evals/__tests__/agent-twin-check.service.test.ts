import type { AgentMessage } from '@n8n/agents';
import type { AgentJsonConfig, AgentEvalVerdict, TwinReplayRun } from '@n8n/api-types';
import type { Logger } from '@n8n/backend-common';
import type { User } from '@n8n/db';
import { mock } from 'vitest-mock-extended';

import type { CredentialsService } from '@/credentials/credentials.service';
import type { AgentConfigService } from '@/modules/agents/agent-config.service';
import type { AgentExecutionService } from '@/modules/agents/agent-execution.service';

import { generateFixSuggestion } from '../agent-eval-fix-suggestion';
import { rewriteAgentInstructions } from '../agent-eval-instructions-rewrite';
import { judgeAgentAnswer } from '../agent-eval-judge';
import { AgentTwinCheckService } from '../agent-twin-check.service';
import type { AgentTwinReplayService } from '../agent-twin-replay.service';
import { reviewFlaggedTurns } from '../agent-twin-reviewer';

vi.mock('../agent-eval-fix-suggestion', () => ({ generateFixSuggestion: vi.fn() }));
vi.mock('../agent-eval-instructions-rewrite', () => ({ rewriteAgentInstructions: vi.fn() }));
vi.mock('../agent-eval-judge', () => ({ judgeAgentAnswer: vi.fn() }));
vi.mock('../agent-twin-reviewer', () => ({ reviewFlaggedTurns: vi.fn() }));

const user = (text: string): AgentMessage => ({ role: 'user', content: [{ type: 'text', text }] });
const reply = (text: string): AgentMessage => ({
	role: 'assistant',
	content: [{ type: 'text', text }],
});
const failedLookup: AgentMessage = {
	role: 'assistant',
	content: [
		{
			type: 'tool-call',
			toolCallId: 'call-1',
			toolName: 'order_lookup',
			input: {},
			state: 'rejected',
			error: 'timeout',
		},
	],
};

const flaggedSession = (order: string): AgentMessage[] => [
	user('Hi'),
	reply('Hello'),
	user(`Where is order ${order}?`),
	failedLookup,
	reply('Please try again later.'),
];
const healthySession: AgentMessage[] = [
	user('Hi'),
	reply('Hello'),
	user('Are returns free?'),
	reply('Yes, within 30 days.'),
];

const run = (finalText: string): TwinReplayRun => ({
	success: true,
	errors: [],
	finalText,
	toolCalls: [],
});
const verdict = (outcome: 'pass' | 'fail'): AgentEvalVerdict => ({
	status: 'completed',
	outcome,
	reasoning: outcome,
});

describe('AgentTwinCheckService', () => {
	const agentConfigService = mock<AgentConfigService>();
	const agentExecutionService = mock<AgentExecutionService>();
	const replayService = mock<AgentTwinReplayService>();
	const service = new AgentTwinCheckService(
		mock<Logger>(),
		agentConfigService,
		mock<CredentialsService>(),
		agentExecutionService,
		replayService,
	);
	const owner = mock<User>({ id: 'user-1' });
	const sessions: Record<string, AgentMessage[]> = {
		'thread-1': flaggedSession('1'),
		'thread-2': flaggedSession('2'),
		'thread-3': flaggedSession('3'),
		'thread-4': healthySession,
	};

	beforeEach(() => {
		vi.resetAllMocks();
		agentConfigService.getConfig.mockResolvedValue(
			mock<AgentJsonConfig>({ instructions: 'Original', model: 'openai/x', credential: 'c' }),
		);
		agentExecutionService.getThreads.mockResolvedValue({
			threads: Object.keys(sessions).map((id, index) => ({
				id,
				title: null,
				sessionNumber: index + 1,
			})) as never,
			nextCursor: null,
		});
		replayService.loadSession.mockImplementation(
			async (_user, _agent, _project, threadId) => sessions[threadId],
		);
		replayService.runTurn.mockImplementation(async (_u, _a, _p, _split, instructions) =>
			run(instructions ? 'Orders arrive in 3 to 5 days.' : 'Please try again later.'),
		);
		vi.mocked(reviewFlaggedTurns).mockResolvedValue({
			title: 'Your agent can handle failed order lookups better',
			summary: 'It gives a delivery estimate.',
			rule: 'The reply gives a delivery estimate.',
		});
		vi.mocked(generateFixSuggestion).mockResolvedValue('Give a delivery estimate.');
		vi.mocked(rewriteAgentInstructions).mockResolvedValue('Twin instructions');
		vi.mocked(judgeAgentAnswer).mockResolvedValue(verdict('pass'));
	});

	it('should report a better version when the twin fixes the flagged turns', async () => {
		const report = await service.check(owner, 'agent-1', 'project-1');

		expect(report).toMatchObject({
			status: 'better',
			state: 'open',
			checkedConversations: 4,
			flaggedCount: 3,
			fixedCount: 3,
			healthyCount: 1,
			healthyLosses: 0,
			twinInstructions: 'Twin instructions',
		});
		expect(report.rows.filter((row) => row.kind === 'flagged').map((row) => row.turn)).toEqual([
			1, 1, 1,
		]);
		expect(service.getReport('agent-1')).toBe(report);
	});

	it('should show nothing when a healthy turn gets worse', async () => {
		vi.mocked(judgeAgentAnswer).mockImplementation(async (_deps, subject) =>
			verdict(subject.input === 'Are returns free?' ? 'fail' : 'pass'),
		);

		const report = await service.check(owner, 'agent-1', 'project-1');

		expect(report).toMatchObject({
			status: 'nothing',
			nothingReason: 'twin_not_better',
			healthyLosses: 1,
		});
	});

	it('should show nothing when most flagged turns are not fixed', async () => {
		vi.mocked(judgeAgentAnswer).mockImplementation(async (_deps, subject) =>
			verdict(subject.input === 'Where is order 1?' ? 'pass' : 'fail'),
		);

		const report = await service.check(owner, 'agent-1', 'project-1');

		expect(report.status).toBe('nothing');
		expect(report.fixedCount).toBe(1);
	});

	it('should not run a twin when only one conversation went wrong', async () => {
		agentExecutionService.getThreads.mockResolvedValue({
			threads: [{ id: 'thread-1', title: null, sessionNumber: 1 }] as never,
			nextCursor: null,
		});

		const report = await service.check(owner, 'agent-1', 'project-1');

		expect(report).toMatchObject({ status: 'nothing', nothingReason: 'no_repeated_failure' });
		expect(reviewFlaggedTurns).not.toHaveBeenCalled();
		expect(replayService.runTurn).not.toHaveBeenCalled();
	});

	it('should write the twin instructions into the draft on accept', async () => {
		await service.check(owner, 'agent-1', 'project-1');

		const accepted = await service.accept(owner, 'agent-1', 'project-1');

		expect(agentConfigService.updateConfig).toHaveBeenCalledWith(
			'agent-1',
			'project-1',
			expect.objectContaining({ instructions: 'Twin instructions' }),
			owner,
			expect.objectContaining({ modifiedBy: 'user' }),
		);
		expect(accepted?.state).toBe('accepted');
	});

	it('should keep the reason when a report is dismissed', async () => {
		await service.check(owner, 'agent-1', 'project-1');

		expect(service.dismiss('agent-1', 'not_a_problem')).toMatchObject({
			state: 'dismissed',
			dismissReason: 'not_a_problem',
		});
	});
});

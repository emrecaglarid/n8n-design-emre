import type { AgentMessage } from '@n8n/agents';
import type { InstanceAiEvalAgentExecutionResult } from '@n8n/api-types';
import type { User } from '@n8n/db';
import { BadRequestError, NotFoundError } from '@n8n/errors';
import { mock } from 'vitest-mock-extended';

import type { AgentExecutionThread } from '../../agents/entities/agent-execution-thread.entity';
import type { AgentMessageEntity } from '../../agents/entities/agent-message.entity';
import type { AgentExecutionThreadRepository } from '../../agents/repositories/agent-execution-thread.repository';
import type { AgentMessageRepository } from '../../agents/repositories/agent-message.repository';
import type { EvalAgentExecutionService } from '../../instance-ai/eval/agent-execution.service';
import { AgentTwinReplayService, recordedToolHints } from '../agent-twin-replay.service';
import { splitSessionAtTurn } from '../agent-twin-session';

const user = (text: string): AgentMessage => ({ role: 'user', content: [{ type: 'text', text }] });
const assistant = (text: string): AgentMessage => ({
	role: 'assistant',
	content: [{ type: 'text', text }],
});
const lookup = (state: 'resolved' | 'rejected'): AgentMessage => ({
	role: 'assistant',
	content: [
		state === 'resolved'
			? {
					type: 'tool-call',
					toolCallId: 'call-1',
					toolName: 'order_lookup',
					input: { orderId: '42' },
					state: 'resolved',
					output: { status: 'shipped' },
				}
			: {
					type: 'tool-call',
					toolCallId: 'call-1',
					toolName: 'order_lookup',
					input: { orderId: '42' },
					state: 'rejected',
					error: 'timeout',
				},
	],
});

const session: AgentMessage[] = [
	user('Hi'),
	assistant('Hello, how can I help?'),
	user('Where is order 42?'),
	lookup('rejected'),
	assistant('Please try again later.'),
	user('Thanks'),
	assistant('You are welcome.'),
];

describe('splitSessionAtTurn', () => {
	it('should return the history before the turn and the recorded reply', () => {
		const split = splitSessionAtTurn(session, 1);

		expect(split).toEqual({
			history: session.slice(0, 2),
			input: 'Where is order 42?',
			recordedText: 'Please try again later.',
			recordedToolCalls: [{ tool: 'order_lookup', input: { orderId: '42' }, error: 'timeout' }],
			turnCount: 3,
		});
	});

	it('should return an empty history for the first turn', () => {
		expect(splitSessionAtTurn(session, 0)?.history).toEqual([]);
	});

	it('should keep tool outputs of resolved calls', () => {
		const split = splitSessionAtTurn([user('Where is 42?'), lookup('resolved')], 0);

		expect(split?.recordedToolCalls).toEqual([
			{ tool: 'order_lookup', input: { orderId: '42' }, output: { status: 'shipped' } },
		]);
	});

	it('should leave out steps the model provider ran itself', () => {
		const providerStep: AgentMessage = {
			role: 'assistant',
			content: [
				{
					type: 'tool-call',
					toolCallId: 'call-0',
					toolName: 'openai.tool_search',
					input: {},
					providerExecuted: true,
					state: 'resolved',
					output: {},
				},
			],
		};

		const split = splitSessionAtTurn([user('Where is 42?'), providerStep, lookup('rejected')], 0);

		expect(split?.recordedToolCalls.map((call) => call.tool)).toEqual(['order_lookup']);
	});

	it('should not count tool-sourced user messages as turns', () => {
		const toolSourced: AgentMessage = {
			role: 'user',
			content: [{ type: 'text', text: 'File contents' }],
			origin: { kind: 'tool', toolName: 'read_file' },
		};

		const split = splitSessionAtTurn([user('Read it'), toolSourced, user('Now summarize')], 1);

		expect(split?.input).toBe('Now summarize');
		expect(split?.history).toHaveLength(2);
		expect(split?.turnCount).toBe(2);
	});

	it('should return undefined for a turn that does not exist', () => {
		expect(splitSessionAtTurn(session, 3)).toBeUndefined();
	});
});

describe('recordedToolHints', () => {
	it('should return undefined when no tools ran', () => {
		expect(recordedToolHints([])).toBeUndefined();
	});

	it('should describe outputs and failures', () => {
		const hints = recordedToolHints([
			{ tool: 'order_lookup', input: {}, output: { status: 'shipped' } },
			{ tool: 'refund', input: {}, error: 'timeout' },
		]);

		expect(hints).toContain('- order_lookup returned: {"status":"shipped"}');
		expect(hints).toContain('- refund failed with: timeout');
	});
});

describe('AgentTwinReplayService', () => {
	const recordedLookup = [{ tool: 'order_lookup', input: { orderId: '42' }, error: 'timeout' }];
	const threadRepository = mock<AgentExecutionThreadRepository>();
	const messageRepository = mock<AgentMessageRepository>();
	const executionService = mock<EvalAgentExecutionService>();
	const service = new AgentTwinReplayService(threadRepository, messageRepository, executionService);
	const owner = mock<User>({ id: 'user-1' });
	const thread = mock<AgentExecutionThread>({
		id: 'thread-1',
		projectId: 'project-1',
		agentId: 'agent-1',
		accessScope: 'project',
	});

	beforeEach(() => {
		vi.resetAllMocks();
		threadRepository.findOneBy.mockResolvedValue(thread);
		messageRepository.findRuntimeMessages.mockResolvedValue(
			session.map((content) => ({ content, modelContent: null }) as AgentMessageEntity),
		);
		executionService.executeWithLlmMock.mockResolvedValue(
			mock<InstanceAiEvalAgentExecutionResult>({
				success: true,
				errors: [],
				finalText: 'Your order shipped.',
				toolCalls: [],
			}),
		);
	});

	it('should run the original and the twin with the real history', async () => {
		const result = await service.replayTurn(owner, 'agent-1', 'project-1', {
			threadId: 'thread-1',
			turn: 1,
			twinInstructions: 'Give a delivery estimate when the lookup fails.',
		});

		expect(executionService.executeWithLlmMock).toHaveBeenCalledTimes(2);
		expect(executionService.executeWithLlmMock).toHaveBeenCalledWith(
			'agent-1',
			owner,
			expect.objectContaining({ projectId: 'project-1' }),
			'Where is order 42?',
			{ history: session.slice(0, 2), recordedToolResults: recordedLookup },
		);
		expect(executionService.executeWithLlmMock).toHaveBeenCalledWith(
			'agent-1',
			owner,
			expect.objectContaining({ projectId: 'project-1' }),
			'Where is order 42?',
			{
				history: session.slice(0, 2),
				recordedToolResults: recordedLookup,
				instructions: 'Give a delivery estimate when the lookup fails.',
			},
		);
		expect(result.recorded.finalText).toBe('Please try again later.');
		expect(result.original).toHaveLength(1);
		expect(result.twin[0].finalText).toBe('Your order shipped.');
	});

	it('should run each version as many times as asked', async () => {
		await service.replayTurn(owner, 'agent-1', 'project-1', {
			threadId: 'thread-1',
			turn: 1,
			twinInstructions: 'Changed',
			runs: 2,
		});

		expect(executionService.executeWithLlmMock).toHaveBeenCalledTimes(4);
	});

	it('should reject a session of another agent', async () => {
		threadRepository.findOneBy.mockResolvedValue(
			mock<AgentExecutionThread>({ ...thread, agentId: 'agent-2' }),
		);

		await expect(
			service.replayTurn(owner, 'agent-1', 'project-1', {
				threadId: 'thread-1',
				turn: 1,
				twinInstructions: 'Changed',
			}),
		).rejects.toThrow(NotFoundError);
	});

	it('should reject a turn the session does not have', async () => {
		await expect(
			service.replayTurn(owner, 'agent-1', 'project-1', {
				threadId: 'thread-1',
				turn: 9,
				twinInstructions: 'Changed',
			}),
		).rejects.toThrow(BadRequestError);
		expect(executionService.executeWithLlmMock).not.toHaveBeenCalled();
	});
});

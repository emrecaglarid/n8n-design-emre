import type { AgentMessage } from '@n8n/agents';
import type {
	InstanceAiEvalAgentExecutionResult,
	TwinReplayOptions,
	TwinReplayResult,
	TwinReplayRun,
	TwinReplayToolCall,
} from '@n8n/api-types';
import type { User } from '@n8n/db';
import { Service } from '@n8n/di';
import { BadRequestError, NotFoundError } from '@n8n/errors';

import { AgentExecutionThreadRepository } from '@/modules/agents/repositories/agent-execution-thread.repository';
import { AgentMessageRepository } from '@/modules/agents/repositories/agent-message.repository';
import { threadBelongsTo } from '@/modules/agents/utils/agent-thread-access';
import { EvalAgentExecutionService } from '@/modules/instance-ai/eval/agent-execution.service';
import {
	redactSecretValuePatterns,
	truncateForLlm,
} from '@/modules/instance-ai/eval/request-sanitizer';

import { splitSessionAtTurn, type SessionTurnSplit } from './agent-twin-session';

// Matches the cap on `scenarioHints` in the mocked-run request.
const MAX_SCENARIO_HINT_CHARS = 2_000;
const MAX_HINT_VALUE_CHARS = 400;

function hintValue(value: unknown): string {
	let serialized: string;
	try {
		serialized = typeof value === 'string' ? value : JSON.stringify(value);
	} catch {
		serialized = String(value);
	}
	return truncateForLlm(redactSecretValuePatterns(serialized ?? ''), MAX_HINT_VALUE_CHARS);
}

/**
 * Tells the generated mocks what the real tools returned at this turn. Tools
 * with a recorded result get that result played back. The hints cover calls
 * the original never made.
 */
export function recordedToolHints(toolCalls: TwinReplayToolCall[]): string | undefined {
	if (toolCalls.length === 0) return undefined;
	const lines = toolCalls.map((call) =>
		call.error !== undefined
			? `- ${call.tool} failed with: ${hintValue(call.error)}`
			: `- ${call.tool} returned: ${hintValue(call.output)}`,
	);
	const text = `In the real conversation, the tools gave these results. Return the same facts.\n${lines.join('\n')}`;
	return truncateForLlm(text, MAX_SCENARIO_HINT_CHARS);
}

function toRun(result: InstanceAiEvalAgentExecutionResult): TwinReplayRun {
	return {
		success: result.success,
		errors: result.errors,
		finalText: result.finalText,
		toolCalls: result.toolCalls.map((call) => ({
			tool: call.tool,
			input: call.input,
			...(call.output !== undefined ? { output: call.output } : {}),
			// A failed call has no report entry of its own; the mock layer marks it with a long note.
			...(call.error !== undefined
				? { error: call.error.startsWith('Not attributed') ? 'Failed' : call.error }
				: {}),
		})),
	};
}

/**
 * Replays one turn of a real session up to turn k. The agent as saved and a
 * twin with other instructions each write that turn again. They get the real
 * history before it, and mocked tools. Nothing is saved.
 */
@Service()
export class AgentTwinReplayService {
	constructor(
		private readonly threadRepository: AgentExecutionThreadRepository,
		private readonly messageRepository: AgentMessageRepository,
		private readonly executionService: EvalAgentExecutionService,
	) {}

	/** Loads a session's model history. Throws when the user can't see the session. */
	async loadSession(
		user: User,
		agentId: string,
		projectId: string,
		threadId: string,
	): Promise<AgentMessage[]> {
		const thread = await this.threadRepository.findOneBy({ id: threadId });
		if (!thread || !threadBelongsTo(thread, projectId, agentId, user.id)) {
			throw new NotFoundError(`Session ${threadId} not found`);
		}
		const entities = await this.messageRepository.findRuntimeMessages({ threadId });
		return entities.map((entity) => entity.modelContent ?? entity.content);
	}

	/** Runs one turn again with the recorded history and tool results. */
	async runTurn(
		user: User,
		agentId: string,
		projectId: string,
		split: SessionTurnSplit,
		instructions?: string,
	): Promise<TwinReplayRun> {
		const scenarioHints = recordedToolHints(split.recordedToolCalls);
		return toRun(
			await this.executionService.executeWithLlmMock(
				agentId,
				user,
				{ projectId, ...(scenarioHints ? { scenarioHints } : {}) },
				split.input,
				{
					history: split.history,
					recordedToolResults: split.recordedToolCalls,
					...(instructions ? { instructions } : {}),
				},
			),
		);
	}

	async replayTurn(
		user: User,
		agentId: string,
		projectId: string,
		options: TwinReplayOptions,
	): Promise<TwinReplayResult> {
		const messages = await this.loadSession(user, agentId, projectId, options.threadId);
		const split = splitSessionAtTurn(messages, options.turn);
		if (!split) {
			throw new BadRequestError(
				`Session ${options.threadId} has no turn ${options.turn} to replay`,
			);
		}

		const runs = options.runs ?? 1;
		const runVersion = async (instructions?: string) =>
			await Promise.all(
				Array.from(
					{ length: runs },
					async () => await this.runTurn(user, agentId, projectId, split, instructions),
				),
			);

		const [original, twin] = await Promise.all([
			runVersion(),
			runVersion(options.twinInstructions),
		]);

		return {
			threadId: options.threadId,
			turn: options.turn,
			turnCount: split.turnCount,
			input: split.input,
			recorded: { finalText: split.recordedText, toolCalls: split.recordedToolCalls },
			original,
			twin,
		};
	}
}

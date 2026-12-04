import { isLlmMessage, type AgentMessage } from '@n8n/agents';
import type {
	AgentTwinDismissReason,
	AgentTwinHistoryMessage,
	AgentTwinReport,
	AgentTwinReportRow,
	TwinReplayRun,
} from '@n8n/api-types';
import { Logger } from '@n8n/backend-common';
import type { User } from '@n8n/db';
import { Service } from '@n8n/di';
import pLimit from 'p-limit';

import { CredentialsService } from '@/credentials/credentials.service';
import { AgentConfigService } from '@/modules/agents/agent-config.service';
import { AgentExecutionService } from '@/modules/agents/agent-execution.service';
import { toSessionTitle } from '@/modules/agents/agent-session-read';
import { getAgentConfigHash } from '@/modules/agents/utils/agent-config-hash';

import { generateFixSuggestion } from './agent-eval-fix-suggestion';
import { rewriteAgentInstructions } from './agent-eval-instructions-rewrite';
import { judgeAgentAnswer } from './agent-eval-judge';
import { AgentTwinReplayService } from './agent-twin-replay.service';
import { reviewFlaggedTurns } from './agent-twin-reviewer';
import { splitSessionAtTurn, type SessionTurnSplit } from './agent-twin-session';

// Act only on a failure seen in more than one conversation.
const MIN_FLAGGED_TURNS = 2;
const MAX_FLAGGED_TURNS = 5;
const MAX_HEALTHY_TURNS = 4;
const MAX_SESSIONS_READ = 25;
const REPLAY_CONCURRENCY = 4;

type Candidate = {
	threadId: string;
	sessionTitle: string;
	turn: number;
	kind: 'flagged' | 'healthy';
	split: SessionTurnSplit;
};

function failedTools(split: SessionTurnSplit): string[] {
	return split.recordedToolCalls.flatMap((call) => (call.error !== undefined ? [call.tool] : []));
}

const MAX_HISTORY_MESSAGES = 8;

/** Earlier messages as plain text, for the details view. Tool traffic is left out. */
function historyText(history: AgentMessage[]): AgentTwinHistoryMessage[] {
	const messages = history.flatMap((message): AgentTwinHistoryMessage[] => {
		if (!isLlmMessage(message)) return [];
		if (message.role !== 'user' && message.role !== 'assistant') return [];
		if (message.role === 'user' && message.origin !== undefined) return [];
		const text = message.content
			.flatMap((part) => (part.type === 'text' ? [part.text] : []))
			.join('\n')
			.trim();
		return text ? [{ role: message.role, text }] : [];
	});
	return messages.slice(-MAX_HISTORY_MESSAGES);
}

function replyText(run: TwinReplayRun): string {
	return run.success ? run.finalText : '';
}

/**
 * Agent twin check (PoC). Reads recent sessions, names one repeated failure,
 * makes a twin with changed instructions, and replays the failing turns plus
 * some healthy ones. The twin is shown only when it fixes most failing turns
 * and makes no healthy turn worse.
 *
 * Reports live in memory and are lost on restart. That is enough for a demo.
 */
@Service()
export class AgentTwinCheckService {
	private readonly reports = new Map<string, AgentTwinReport>();

	private readonly running = new Set<string>();

	constructor(
		private readonly logger: Logger,
		private readonly agentConfigService: AgentConfigService,
		private readonly credentialsService: CredentialsService,
		private readonly agentExecutionService: AgentExecutionService,
		private readonly replayService: AgentTwinReplayService,
	) {}

	getReport(agentId: string): AgentTwinReport | null {
		return this.reports.get(agentId) ?? null;
	}

	isChecking(agentId: string): boolean {
		return this.running.has(agentId);
	}

	async check(user: User, agentId: string, projectId: string): Promise<AgentTwinReport> {
		this.running.add(agentId);
		try {
			return await this.runCheck(user, agentId, projectId);
		} finally {
			this.running.delete(agentId);
		}
	}

	private async runCheck(user: User, agentId: string, projectId: string): Promise<AgentTwinReport> {
		const ctx = { agentId, projectId, user };
		const deps = {
			agentConfigService: this.agentConfigService,
			credentialsService: this.credentialsService,
			logger: this.logger,
		};
		const config = await this.agentConfigService.getConfig(agentId, projectId);
		const { flagged, healthy, sessionsRead } = await this.collectCandidates(
			user,
			agentId,
			projectId,
		);

		const empty = (nothingReason: AgentTwinReport['nothingReason']): AgentTwinReport =>
			this.save({
				agentId,
				createdAt: new Date().toISOString(),
				status: 'nothing',
				state: 'open',
				checkedConversations: sessionsRead,
				nothingReason,
				title: null,
				summary: null,
				rule: null,
				suggestion: null,
				currentInstructions: config.instructions,
				twinInstructions: null,
				flaggedCount: flagged.length,
				fixedCount: 0,
				healthyCount: healthy.length,
				healthyLosses: 0,
				rows: [],
			});

		if (sessionsRead === 0) return empty('not_enough_conversations');
		if (flagged.length < MIN_FLAGGED_TURNS) return empty('no_repeated_failure');

		const review = await reviewFlaggedTurns(
			deps,
			flagged.map(({ split }) => ({
				input: split.input,
				reply: split.recordedText,
				failedTools: failedTools(split),
			})),
			ctx,
		);
		if (!review) return empty('no_repeated_failure');

		const first = flagged[0].split;
		const suggestion = await generateFixSuggestion(
			deps,
			{ input: first.input, output: first.recordedText, rule: review.rule, reasoning: null },
			ctx,
		);
		if (!suggestion) return empty('twin_not_better');

		let twinInstructions: string;
		try {
			twinInstructions = await rewriteAgentInstructions(
				deps,
				{
					currentInstructions: config.instructions,
					suggestions: [{ suggestion, rule: review.rule }],
					replaceConflicts: true,
				},
				ctx,
			);
		} catch (error) {
			this.logger.warn('[AgentTwinCheck] The instructions rewrite failed', {
				error: error instanceof Error ? error.message : String(error),
			});
			return empty('twin_not_better');
		}

		const limit = pLimit(REPLAY_CONCURRENCY);
		const rows = await Promise.all(
			[...flagged, ...healthy].map(
				async (candidate) =>
					await limit(
						async () => await this.replayAndJudge(ctx, candidate, twinInstructions, review.rule),
					),
			),
		);

		const fixedCount = rows.filter((row) => row.kind === 'flagged' && row.fixed).length;
		const healthyLosses = rows.filter((row) => row.kind === 'healthy' && row.worse).length;
		// The win rule is fixed before the run: most flagged turns fixed, no healthy turn worse.
		const better = fixedCount * 2 > flagged.length && healthyLosses === 0;

		return this.save({
			agentId,
			createdAt: new Date().toISOString(),
			status: better ? 'better' : 'nothing',
			state: 'open',
			checkedConversations: sessionsRead,
			...(better ? {} : { nothingReason: 'twin_not_better' as const }),
			title: review.title,
			summary: review.summary,
			rule: review.rule,
			suggestion,
			currentInstructions: config.instructions,
			twinInstructions,
			flaggedCount: flagged.length,
			fixedCount,
			healthyCount: healthy.length,
			healthyLosses,
			rows,
		});
	}

	async accept(
		user: User,
		agentId: string,
		projectId: string,
		pushRef?: string,
	): Promise<AgentTwinReport | null> {
		const report = this.reports.get(agentId);
		if (!report) return null;
		if (report.status !== 'better' || !report.twinInstructions) return report;

		const config = await this.agentConfigService.getConfig(agentId, projectId);
		// Writes to the draft only. The owner publishes as usual.
		await this.agentConfigService.updateConfig(
			agentId,
			projectId,
			{ ...config, instructions: report.twinInstructions },
			user,
			{ baseConfigHash: getAgentConfigHash(config), modifiedBy: 'user', pushRef },
		);
		return this.save({ ...report, state: 'accepted' });
	}

	dismiss(agentId: string, reason: AgentTwinDismissReason): AgentTwinReport | null {
		const report = this.reports.get(agentId);
		if (!report) return null;
		return this.save({ ...report, state: 'dismissed', dismissReason: reason });
	}

	private save(report: AgentTwinReport): AgentTwinReport {
		this.reports.set(report.agentId, report);
		return report;
	}

	/**
	 * Flagged turns: a tool call failed. Healthy turns: the second turn of a
	 * session where no tool failed, used as a control.
	 */
	private async collectCandidates(user: User, agentId: string, projectId: string) {
		const { threads } = await this.agentExecutionService.getThreads(
			projectId,
			agentId,
			user.id,
			MAX_SESSIONS_READ,
		);
		const flagged: Candidate[] = [];
		const healthy: Candidate[] = [];

		for (const thread of threads) {
			const messages = await this.replayService.loadSession(user, agentId, projectId, thread.id);
			const sessionTitle = toSessionTitle(thread.title, thread.sessionNumber);
			const first = splitSessionAtTurn(messages, 0);
			if (!first) continue;

			const turns = Array.from({ length: first.turnCount }, (_, turn) =>
				splitSessionAtTurn(messages, turn),
			);
			const failing = turns.findIndex((split) => split && failedTools(split).length > 0);
			if (failing >= 0) {
				const split = turns[failing];
				if (split && flagged.length < MAX_FLAGGED_TURNS) {
					flagged.push({
						threadId: thread.id,
						sessionTitle,
						turn: failing,
						kind: 'flagged',
						split,
					});
				}
				continue;
			}

			const controlTurn = Math.min(1, first.turnCount - 1);
			const control = turns[controlTurn];
			if (control?.recordedText && healthy.length < MAX_HEALTHY_TURNS) {
				healthy.push({
					threadId: thread.id,
					sessionTitle,
					turn: controlTurn,
					kind: 'healthy',
					split: control,
				});
			}
		}

		return { flagged, healthy, sessionsRead: threads.length };
	}

	private async replayAndJudge(
		ctx: { agentId: string; projectId: string; user: User },
		candidate: Candidate,
		twinInstructions: string,
		rule: string,
	): Promise<AgentTwinReportRow> {
		const { agentId, projectId, user } = ctx;
		const { split } = candidate;
		const [original, twin] = await Promise.all([
			this.replayService.runTurn(user, agentId, projectId, split),
			this.replayService.runTurn(user, agentId, projectId, split, twinInstructions),
		]);
		const originalReply = replyText(original);
		const twinReply = replyText(twin);
		const deps = {
			agentConfigService: this.agentConfigService,
			credentialsService: this.credentialsService,
			logger: this.logger,
		};

		const verdict =
			candidate.kind === 'flagged'
				? await judgeAgentAnswer(
						deps,
						{ input: split.input, output: twinReply, criteria: rule, expectedOutput: null },
						ctx,
					)
				: await judgeAgentAnswer(
						deps,
						{
							input: split.input,
							output: twinReply,
							// The reference is the reply the user got in the real session. A single
							// fresh run varies too much to be the bar.
							criteria: `The reply is correct and answers what the user asked, at least as well as this reference reply. Different wording, shorter wording and extra correct details are fine. Fail only if the reply is wrong, misses the question, or is clearly less helpful. Reference reply: "${split.recordedText}"`,
							expectedOutput: null,
						},
						ctx,
					);
		const passed = verdict.status === 'completed' && verdict.outcome === 'pass';

		return {
			threadId: candidate.threadId,
			sessionTitle: candidate.sessionTitle,
			turn: candidate.turn,
			kind: candidate.kind,
			input: split.input,
			recordedReply: split.recordedText,
			originalReply,
			twinReply,
			// An empty twin reply or an ungraded verdict never counts as a win.
			...(candidate.kind === 'flagged'
				? { fixed: twinReply.length > 0 && passed }
				: { worse: twinReply.length === 0 || !passed }),
			reasoning: verdict.reasoning,
			history: historyText(split.history),
			toolCalls: split.recordedToolCalls,
			twinToolCalls: twin.toolCalls,
		};
	}
}

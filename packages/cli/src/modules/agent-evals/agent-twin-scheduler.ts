import { Logger } from '@n8n/backend-common';
import { EventService } from '@n8n/backend-services';
import { UserRepository } from '@n8n/db';
import { Service } from '@n8n/di';

import { AgentEvalsFlagGate } from './agent-evals-flag-gate';
import { AgentTwinCheckService } from './agent-twin-check.service';

/** Wait for the conversation to go quiet before a check starts. */
const DEFAULT_QUIET_MS = 20_000;

/**
 * Agent twin PoC: starts a check after new conversations, so owners never run
 * one by hand. It waits until an agent's sessions go quiet, runs one check at
 * a time for each agent, and leaves an open update alone until the owner acts.
 *
 * The production version needs a cadence with back-off and a budget. This one
 * runs after every quiet period, which is enough for a demo.
 */
@Service()
export class AgentTwinScheduler {
	private readonly timers = new Map<string, NodeJS.Timeout>();

	private readonly quietMs = Number(process.env.N8N_AGENT_TWIN_QUIET_MS) || DEFAULT_QUIET_MS;

	constructor(
		private readonly logger: Logger,
		private readonly eventService: EventService,
		private readonly userRepository: UserRepository,
		private readonly flagGate: AgentEvalsFlagGate,
		private readonly checkService: AgentTwinCheckService,
	) {}

	start() {
		this.eventService.on('agent-turn-recorded', ({ agentId, projectId, userId }) => {
			if (!userId) return;
			this.schedule(agentId, projectId, userId);
		});
	}

	private schedule(agentId: string, projectId: string, userId: string) {
		clearTimeout(this.timers.get(agentId));
		const timer = setTimeout(() => {
			this.timers.delete(agentId);
			void this.run(agentId, projectId, userId);
		}, this.quietMs);
		this.timers.set(agentId, timer);
	}

	private async run(agentId: string, projectId: string, userId: string) {
		if (this.checkService.isChecking(agentId)) return;
		const current = this.checkService.getReport(agentId);
		if (current?.status === 'better' && current.state === 'open') return;

		try {
			const user = await this.userRepository.findByIdWithRole(userId);
			if (!user || !(await this.flagGate.isEnabled(user))) return;
			const report = await this.checkService.check(user, agentId, projectId);
			this.logger.info('[AgentTwin] Background check finished', {
				agentId,
				status: report.status,
			});
		} catch (error) {
			this.logger.warn('[AgentTwin] Background check failed', {
				agentId,
				error: error instanceof Error ? error.message : String(error),
			});
		}
	}
}

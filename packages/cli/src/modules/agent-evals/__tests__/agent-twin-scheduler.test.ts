import type { AgentTwinReport } from '@n8n/api-types';
import type { Logger } from '@n8n/backend-common';
import { EventService } from '@n8n/backend-services';
import type { User, UserRepository } from '@n8n/db';
import { mock } from 'vitest-mock-extended';

import type { AgentEvalsFlagGate } from '../agent-evals-flag-gate';
import type { AgentTwinCheckService } from '../agent-twin-check.service';
import { AgentTwinScheduler } from '../agent-twin-scheduler';

describe('AgentTwinScheduler', () => {
	const eventService = new EventService();
	const userRepository = mock<UserRepository>();
	const flagGate = mock<AgentEvalsFlagGate>();
	const checkService = mock<AgentTwinCheckService>();
	const owner = mock<User>({ id: 'user-1' });
	const turn = { agentId: 'agent-1', projectId: 'project-1', threadId: 't1', userId: 'user-1' };

	beforeAll(() => {
		new AgentTwinScheduler(
			mock<Logger>(),
			eventService,
			userRepository,
			flagGate,
			checkService,
		).start();
	});

	beforeEach(() => {
		vi.useFakeTimers();
		vi.resetAllMocks();
		userRepository.findByIdWithRole.mockResolvedValue(owner);
		flagGate.isEnabled.mockResolvedValue(true);
		checkService.isChecking.mockReturnValue(false);
		checkService.getReport.mockReturnValue(null);
		checkService.check.mockResolvedValue(mock<AgentTwinReport>({ status: 'nothing' }));
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('should check once after the conversations go quiet', async () => {
		eventService.emit('agent-turn-recorded', turn);
		eventService.emit('agent-turn-recorded', turn);
		await vi.advanceTimersByTimeAsync(10_000);
		eventService.emit('agent-turn-recorded', turn);

		await vi.advanceTimersByTimeAsync(19_000);
		expect(checkService.check).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(2_000);
		expect(checkService.check).toHaveBeenCalledTimes(1);
		expect(checkService.check).toHaveBeenCalledWith(owner, 'agent-1', 'project-1');
	});

	it('should leave an open update alone', async () => {
		checkService.getReport.mockReturnValue(
			mock<AgentTwinReport>({ status: 'better', state: 'open' }),
		);

		eventService.emit('agent-turn-recorded', turn);
		await vi.advanceTimersByTimeAsync(21_000);

		expect(checkService.check).not.toHaveBeenCalled();
	});

	it('should skip turns without an n8n user and users without the flag', async () => {
		eventService.emit('agent-turn-recorded', { ...turn, userId: undefined });
		await vi.advanceTimersByTimeAsync(21_000);
		flagGate.isEnabled.mockResolvedValue(false);
		eventService.emit('agent-turn-recorded', turn);
		await vi.advanceTimersByTimeAsync(21_000);

		expect(checkService.check).not.toHaveBeenCalled();
	});
});

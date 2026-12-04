import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { AgentTwinDismissReason, AgentTwinReport } from '@n8n/api-types';
import { useRootStore } from '@n8n/stores/useRootStore';

import * as agentEvalsApi from './agentEvals.api';

type TwinAction = 'accept' | 'dismiss';

/**
 * The twin's latest report for each agent. The header pill and the Improvements tab
 * panel both read it, so a change in one shows in the other.
 *
 * Everything is keyed by agent id, so a slow answer that lands after the user
 * switched agents still lands on the agent it was for.
 */
export const useAgentTwinStore = defineStore('agentTwin', () => {
	const rootStore = useRootStore();

	/** `undefined`: not fetched yet. `null`: no check has run. */
	const reportsByAgentId = ref<Record<string, AgentTwinReport | null>>({});
	/** A background check runs now for the agent. */
	const checkingByAgentId = ref<Record<string, boolean>>({});
	const actionByAgentId = ref<Record<string, TwinAction | undefined>>({});
	/** The Improvements tab shows the "What's new" details instead of the update card. */
	const detailsOpenByAgentId = ref<Record<string, boolean>>({});
	const inFlightFetches = new Map<string, Promise<AgentTwinReport | null>>();

	const getReport = (agentId: string) => reportsByAgentId.value[agentId] ?? null;

	const setDetailsOpen = (agentId: string, open: boolean) => {
		detailsOpenByAgentId.value = { ...detailsOpenByAgentId.value, [agentId]: open };
	};

	const setReport = (agentId: string, report: AgentTwinReport | null) => {
		const previous = reportsByAgentId.value[agentId];
		// A new report starts at the update card, not at the old report's details.
		if (previous && previous.createdAt !== report?.createdAt) setDetailsOpen(agentId, false);
		reportsByAgentId.value = { ...reportsByAgentId.value, [agentId]: report };
	};

	// The pill, the poll and the panel can all ask at once, so one request serves them.
	const fetchReport = async (projectId: string, agentId: string) => {
		const existing = inFlightFetches.get(agentId);
		if (existing) return await existing;
		const request = agentEvalsApi
			.getTwinReport(rootStore.restApiContext, projectId, agentId)
			.then(({ report, checking }) => {
				setReport(agentId, report);
				checkingByAgentId.value = { ...checkingByAgentId.value, [agentId]: checking === true };
				return report;
			})
			.finally(() => inFlightFetches.delete(agentId));
		inFlightFetches.set(agentId, request);
		return await request;
	};

	const withAction = async (
		agentId: string,
		action: TwinAction,
		request: () => Promise<{ report: AgentTwinReport | null }>,
	) => {
		if (actionByAgentId.value[agentId]) return getReport(agentId);
		actionByAgentId.value = { ...actionByAgentId.value, [agentId]: action };
		try {
			const { report } = await request();
			setReport(agentId, report);
			setDetailsOpen(agentId, false);
			return report;
		} finally {
			actionByAgentId.value = { ...actionByAgentId.value, [agentId]: undefined };
		}
	};

	const accept = async (projectId: string, agentId: string) =>
		await withAction(
			agentId,
			'accept',
			async () =>
				await agentEvalsApi.acceptTwinReport(rootStore.restApiContext, projectId, agentId),
		);

	const dismiss = async (projectId: string, agentId: string, reason: AgentTwinDismissReason) =>
		await withAction(
			agentId,
			'dismiss',
			async () =>
				await agentEvalsApi.dismissTwinReport(rootStore.restApiContext, projectId, agentId, reason),
		);

	const openDetails = (agentId: string) => setDetailsOpen(agentId, true);
	const closeDetails = (agentId: string) => setDetailsOpen(agentId, false);

	return {
		reportsByAgentId,
		checkingByAgentId,
		actionByAgentId,
		detailsOpenByAgentId,
		fetchReport,
		accept,
		dismiss,
		openDetails,
		closeDetails,
	};
});

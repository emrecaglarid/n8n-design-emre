import { onScopeDispose, toValue, watch, type MaybeRefOrGetter } from 'vue';
import { useDocumentVisibility } from '@vueuse/core';

import { AGENT_TWIN_REPORT_POLL_INTERVAL } from '@/app/constants/durations';
import { useAgentTwinStore } from '../agentTwin.store';

/**
 * Reads the twin's report now and then every few seconds while `enabled` is
 * true, so a background check shows up without a reload. It pauses while the
 * page is hidden, reads again when the page comes back, and stops on unmount.
 */
export function useAgentTwinPolling(options: {
	projectId: MaybeRefOrGetter<string>;
	agentId: MaybeRefOrGetter<string>;
	enabled: MaybeRefOrGetter<boolean>;
}) {
	const store = useAgentTwinStore();
	const visibility = useDocumentVisibility();
	let timer: ReturnType<typeof setInterval> | undefined;

	const stop = () => {
		if (timer !== undefined) clearInterval(timer);
		timer = undefined;
	};

	const start = (projectId: string, agentId: string) => {
		// A failed read leaves the last answer in place; the next tick tries again.
		const read = () => {
			store.fetchReport(projectId, agentId).catch(() => null);
		};
		read();
		timer = setInterval(read, AGENT_TWIN_REPORT_POLL_INTERVAL);
	};

	watch(
		() =>
			[
				toValue(options.projectId),
				toValue(options.agentId),
				toValue(options.enabled),
				visibility.value,
			] as const,
		([projectId, agentId, enabled, state]) => {
			stop();
			if (!enabled || state === 'hidden' || !projectId || !agentId) return;
			start(projectId, agentId);
		},
		{ immediate: true },
	);

	onScopeDispose(stop);

	return { stop };
}

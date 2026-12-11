import { ref } from 'vue';

import type { SampleTranscriptLine } from '@/features/agents/utils/qualitySample';

/**
 * A run to read in the side test pane, with the title its header shows: a stored session, or,
 * in the design reference, a sample transcript that only lives in this browser.
 */
export type AgentRunSidePaneRun =
	| { threadId: string; title: string; transcript?: undefined }
	| { transcript: SampleTranscriptLine[]; title: string; threadId?: undefined };

// One pane per builder: module state, so the page that opens a run and the view that hosts the
// pane do not need a prop chain between them.
const openRun = ref<AgentRunSidePaneRun | null>(null);

/**
 * Opens a stored session in the side test pane, in place of the test chat. The page under it
 * stays where it was.
 */
export function useAgentRunSidePane() {
	return {
		openRun,
		open(run: AgentRunSidePaneRun) {
			openRun.value = run;
		},
		close() {
			openRun.value = null;
		},
	};
}

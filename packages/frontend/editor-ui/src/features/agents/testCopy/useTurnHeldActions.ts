import type { AgentTestChange } from '@n8n/api-types';
import { useI18n } from '@n8n/i18n';
import { computed, toValue, type MaybeRefOrGetter } from 'vue';

import { useOptionalAgentTestCopyStore } from './testCopy.store';
import { formatTestCopyTime, groupChangesByApp } from './testCopy.utils';

/**
 * The state of the held actions of one assistant turn: the label of the held
 * actions badge under the tool calls row, its note, and whether they can still run.
 */
export function useTurnHeldActions(changes: MaybeRefOrGetter<AgentTestChange[]>) {
	const i18n = useI18n();
	const store = useOptionalAgentTestCopyStore();

	const list = computed(() => toValue(changes));
	const total = computed(() => list.value.length);
	const doneCount = computed(() => list.value.filter((change) => change.appliedAt).length);
	const failedCount = computed(
		() => list.value.filter((change) => !change.appliedAt && store?.applyErrors[change.id]).length,
	);
	const allDone = computed(() => total.value > 0 && doneCount.value === total.value);
	/** Changes were made once; nothing is retried, so the action does not come back. */
	const attempted = computed(() => doneCount.value > 0 || failedCount.value > 0);
	const canApply = computed(() => Boolean(store) && total.value > 0 && !attempted.value);

	/** The badge label, for example "4 actions on hold". */
	const label = computed(() => {
		if (allDone.value) {
			return i18n.baseText('agents.testCopy.turnChanges.made', {
				adjustToNumber: total.value,
				interpolate: { count: String(total.value) },
			});
		}
		if (attempted.value) {
			return i18n.baseText('agents.testCopy.turnChanges.partlyMade', {
				interpolate: { done: String(doneCount.value), count: String(total.value) },
			});
		}
		return i18n.baseText('agents.testCopy.turnChanges', {
			adjustToNumber: total.value,
			interpolate: { count: String(total.value) },
		});
	});

	const note = computed(() => {
		if (allDone.value) {
			const latest = list.value
				.map((change) => change.appliedAt ?? '')
				.sort()
				.at(-1);
			return i18n.baseText('agents.testCopy.turnChanges.doneNote', {
				interpolate: { time: latest ? formatTestCopyTime(latest) : '' },
			});
		}
		if (attempted.value) {
			return i18n.baseText('agents.testCopy.turnChanges.partlyNote', {
				interpolate: { done: String(doneCount.value), count: String(total.value) },
			});
		}
		return i18n.baseText('agents.testCopy.turnChanges.note');
	});

	/** Apps in the order of their first change. */
	const appKeys = computed(() =>
		groupChangesByApp(list.value)
			.reverse()
			.map((group) => ({ key: group.key, appKey: group.appKey })),
	);

	return { total, allDone, attempted, canApply, label, note, appKeys };
}

import type { TabOptions } from '@n8n/design-system';
import type { ComputedRef } from 'vue';
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { LocationQueryValue } from 'vue-router';
import { useI18n, type BaseTextKey } from '@n8n/i18n';

import { COMPARISON_QUERY_PARAM, EXECUTIONS_SECTION_KEY, QUALITY_SECTION_KEY } from '../constants';

export type AgentBuilderMainTab = TabOptions<
	'agent' | 'knowledge' | 'sessions' | 'quality' | 'settings'
>;

type AgentBuilderSection =
	| 'knowledge'
	| typeof EXECUTIONS_SECTION_KEY
	| 'settings'
	| typeof QUALITY_SECTION_KEY
	| null;

const SECTION_QUERY_PARAM = 'section';

function getSectionFromQuery(
	section: LocationQueryValue | LocationQueryValue[] | undefined,
): AgentBuilderSection {
	const value = Array.isArray(section) ? section[0] : section;
	if (
		value === 'knowledge' ||
		value === EXECUTIONS_SECTION_KEY ||
		value === 'settings' ||
		value === QUALITY_SECTION_KEY
	) {
		return value;
	}
	// The old Evals tab is gone. A deep link to it opens Quality, its replacement.
	if (value === 'evals') return QUALITY_SECTION_KEY;
	return null;
}

function getSectionFromTab(tab: AgentBuilderMainTab['value']): AgentBuilderSection {
	if (tab === 'knowledge') return 'knowledge';
	if (tab === 'sessions') return EXECUTIONS_SECTION_KEY;
	if (tab === 'settings') return 'settings';
	if (tab === 'quality') return QUALITY_SECTION_KEY;
	return null;
}

export function useAgentBuilderMainTabs({
	executionsCount,
	failedSessionCount = computed(() => 0),
	routeBacked = computed(() => true),
}: {
	executionsCount: ComputedRef<number>;
	failedSessionCount?: ComputedRef<number>;
	routeBacked?: ComputedRef<boolean>;
}) {
	const route = useRoute();
	const router = useRouter();
	const i18n = useI18n();
	const selectedSection = ref<AgentBuilderSection>(null);

	async function setSelectedSection(section: AgentBuilderSection) {
		selectedSection.value = section;
		if (!routeBacked.value) return;
		await router.replace({
			query: {
				...route.query,
				[SECTION_QUERY_PARAM]: section ?? undefined,
				[COMPARISON_QUERY_PARAM]: undefined,
			},
		});
	}

	const activeMainTab = computed<AgentBuilderMainTab['value']>({
		get() {
			if (selectedSection.value === 'knowledge') return 'knowledge';
			if (selectedSection.value === EXECUTIONS_SECTION_KEY) return 'sessions';
			if (selectedSection.value === 'settings') return 'settings';
			if (selectedSection.value === QUALITY_SECTION_KEY) return 'quality';
			return 'agent';
		},
		set(tab) {
			void setSelectedSection(getSectionFromTab(tab));
		},
	});

	const mainTabOptions = computed<AgentBuilderMainTab[]>(() => [
		{ label: i18n.baseText('agents.builder.header.tab.agent'), value: 'agent' },
		{
			label: i18n.baseText('agents.builder.header.tab.knowledge' as BaseTextKey),
			value: 'knowledge',
		},
		{
			label: i18n.baseText('agents.builder.header.tab.executions'),
			value: 'sessions',
			icon: failedSessionCount.value > 0 ? 'circle-alert' : undefined,
			iconColor: failedSessionCount.value > 0 ? 'danger' : undefined,
			tooltip:
				failedSessionCount.value > 0
					? i18n.baseText('agentSessions.flagCard.title', {
							adjustToNumber: failedSessionCount.value,
							interpolate: { count: String(failedSessionCount.value) },
						})
					: undefined,
		},
		// Quality replaces the Evals tab: the kept examples, and the changes tried on them.
		{ label: i18n.baseText('agentQuality.tab'), value: 'quality' },
		{
			label: i18n.baseText('agents.builder.header.tab.settings' as BaseTextKey),
			value: 'settings',
		},
	]);

	const executionsDescription = computed(() =>
		i18n.baseText('agents.builder.executions.count', {
			adjustToNumber: executionsCount.value,
			interpolate: { count: String(executionsCount.value) },
		}),
	);

	watch(
		() => [routeBacked.value, route.query[SECTION_QUERY_PARAM]] as const,
		([isRouteBacked, section]) => {
			if (!isRouteBacked) return;
			selectedSection.value = getSectionFromQuery(section);
		},
		{ immediate: true },
	);

	return {
		activeMainTab,
		mainTabOptions,
		executionsDescription,
	};
}

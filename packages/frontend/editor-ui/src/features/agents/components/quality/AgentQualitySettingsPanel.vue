<script setup lang="ts">
/**
 * How Improve works, as the "Improve" section of the agent Settings tab. Three groups: what
 * Improve does with a change it finds (the mode), what it tries and when, and who hears about it
 * and where. A change applies at once.
 * GYM FAKE: the settings live in the local store until the backend keeps them for each agent. The
 * reviewer and the people to add are stubs (see `utils/qualitySample.ts`).
 */
import {
	N8nActionDropdown,
	N8nButton,
	N8nIconButton,
	N8nRadioGroup,
	N8nRadioGroupItem,
	N8nSelect2,
	N8nText,
} from '@n8n/design-system';
import type { SelectItem } from '@n8n/design-system/v2/components/Select/Select.types';
import { useI18n } from '@n8n/i18n';
import { useUsersStore } from '@n8n/stores/users.store';
import { computed } from 'vue';

import AgentPanel from '@/features/agents/components/AgentPanel.vue';
import {
	useAgentQualityLocalStore,
	type AutoCheckChannel,
	type AutoCheckTry,
	type AutoCheckWhen,
	type ImproveMode,
} from '@/features/agents/agentQualityLocal.store';
import {
	SAMPLE_PROJECT_PEOPLE,
	SAMPLE_PROJECT_REVIEWER,
} from '@/features/agents/utils/qualitySample';

const i18n = useI18n();
const usersStore = useUsersStore();

// GYM FAKE: the owner of the agent is the builder who is signed in, until the backend names one.
const ownerName = computed(
	() => usersStore.currentUser?.firstName || usersStore.currentUser?.email || '',
);
const local = useAgentQualityLocalStore();

const MODES: ImproveMode[] = ['off', 'suggest', 'apply'];
const TRY: AutoCheckTry[] = ['both', 'newer', 'cheaper'];
const WHEN: AutoCheckWhen[] = ['newModel', 'weekly'];
const CHANNEL: AutoCheckChannel[] = ['inbox', 'inboxSlack', 'inboxEmail'];

const items = <T extends string>(values: T[], prefix: string): SelectItem[] =>
	values.map((value) => ({ value, label: i18n.baseText(`${prefix}.${value}` as never) }));

const tryItems = computed(() => items(TRY, 'agentQuality.landing.settings.try'));
const whenItems = computed(() => items(WHEN, 'agentQuality.landing.settings.when'));
const channelItems = computed(() => items(CHANNEL, 'agentQuality.landing.settings.channel'));

const isMode = (value: unknown): value is ImproveMode => MODES.some((item) => item === value);
const isTry = (value: unknown): value is AutoCheckTry => TRY.some((item) => item === value);
const isWhen = (value: unknown): value is AutoCheckWhen => WHEN.some((item) => item === value);
const isChannel = (value: unknown): value is AutoCheckChannel =>
	CHANNEL.some((item) => item === value);

function setMode(value: unknown) {
	if (isMode(value)) local.settings.mode = value;
}
function setTry(value: unknown) {
	if (isTry(value)) local.settings.tryWhat = value;
}
function setWhen(value: unknown) {
	if (isWhen(value)) local.settings.when = value;
}
function setChannel(value: unknown) {
	if (isChannel(value)) local.settings.channel = value;
}

const off = computed(() => local.settings.mode === 'off');

const addable = computed(() =>
	SAMPLE_PROJECT_PEOPLE.filter((name) => !local.settings.people.includes(name)).map((name) => ({
		id: name,
		label: name,
	})),
);

function addPerson(name: string) {
	if (!local.settings.people.includes(name))
		local.settings.people = [...local.settings.people, name];
}
function removePerson(name: string) {
	local.settings.people = local.settings.people.filter((item) => item !== name);
}
</script>

<template>
	<AgentPanel
		:header="i18n.baseText('agentQuality.settings.section')"
		data-test-id="agent-quality-settings"
	>
		<div :class="$style.panel">
			<section :class="$style.group" aria-labelledby="improve-mode-label">
				<N8nText id="improve-mode-label" tag="h4" size="small" bold color="text-dark">{{
					i18n.baseText('agentQuality.mode.label')
				}}</N8nText>
				<N8nRadioGroup
					:model-value="local.settings.mode"
					aria-labelledby="improve-mode-label"
					:class="$style.modes"
					data-test-id="agent-quality-mode"
					@update:model-value="setMode"
				>
					<N8nRadioGroupItem value="off" :label="i18n.baseText('agentQuality.mode.off')" />
					<N8nRadioGroupItem value="suggest" :label="i18n.baseText('agentQuality.mode.suggest')" />
					<N8nRadioGroupItem
						value="apply"
						:label="i18n.baseText('agentQuality.mode.apply')"
						:description="
							i18n.baseText('agentQuality.mode.apply.description', {
								interpolate: { name: SAMPLE_PROJECT_REVIEWER },
							})
						"
					/>
				</N8nRadioGroup>
			</section>

			<section :class="$style.group">
				<div :class="$style.row">
					<N8nText tag="label" for="quality-try" size="small" color="text-dark">{{
						i18n.baseText('agentQuality.landing.settings.try')
					}}</N8nText>
					<N8nSelect2
						id="quality-try"
						:model-value="local.settings.tryWhat"
						:items="tryItems"
						:disabled="off"
						size="small"
						:class="$style.select"
						data-test-id="agent-quality-try"
						@update:model-value="setTry"
					/>
				</div>
				<div :class="$style.row">
					<N8nText tag="label" for="quality-when" size="small" color="text-dark">{{
						i18n.baseText('agentQuality.landing.settings.when')
					}}</N8nText>
					<N8nSelect2
						id="quality-when"
						:model-value="local.settings.when"
						:items="whenItems"
						:disabled="off"
						size="small"
						:class="$style.select"
						data-test-id="agent-quality-when"
						@update:model-value="setWhen"
					/>
				</div>
			</section>

			<section :class="$style.group" aria-labelledby="improve-hears-label">
				<N8nText id="improve-hears-label" tag="h4" size="small" bold color="text-dark">{{
					i18n.baseText('agentQuality.hears.label')
				}}</N8nText>
				<ul :class="$style.people" data-test-id="agent-quality-people">
					<li :class="$style.person">
						<N8nText size="small" color="text-dark">{{ ownerName }}</N8nText>
					</li>
					<li v-for="name in local.settings.people" :key="name" :class="$style.person">
						<N8nText size="small" color="text-dark">{{ name }}</N8nText>
						<N8nIconButton
							variant="ghost"
							size="mini"
							icon="x"
							:disabled="off"
							:aria-label="i18n.baseText('agentQuality.hears.remove', { interpolate: { name } })"
							@click="removePerson(name)"
						/>
					</li>
				</ul>
				<div :class="$style.peopleFooter">
					<N8nActionDropdown
						v-if="addable.length"
						:items="addable"
						:disabled="off"
						placement="bottom-start"
						data-test-id="agent-quality-add-person"
						@select="addPerson"
					>
						<template #activator>
							<N8nButton variant="ghost" size="small" icon="plus" :disabled="off">{{
								i18n.baseText('agentQuality.hears.add')
							}}</N8nButton>
						</template>
					</N8nActionDropdown>
				</div>
				<div :class="$style.row">
					<N8nText tag="label" for="quality-channel" size="small" color="text-dark">{{
						i18n.baseText('agentQuality.landing.settings.channel')
					}}</N8nText>
					<N8nSelect2
						id="quality-channel"
						:model-value="local.settings.channel"
						:items="channelItems"
						:disabled="off"
						size="small"
						:class="$style.select"
						data-test-id="agent-quality-channel"
						@update:model-value="setChannel"
					/>
				</div>
			</section>
		</div>
	</AgentPanel>
</template>

<style module lang="scss">
// Three groups, set apart by space. Inside a group the rows sit close.
.panel {
	--quality-settings--label: 4rem;

	display: flex;
	flex-direction: column;
	gap: var(--spacing--lg);
}

.group {
	display: flex;
	flex-direction: column;
	gap: var(--spacing--2xs);

	h4 {
		margin: 0;
	}
}

.modes {
	// The DS radio fills its checked state with the brand token. Agents use the V4 near-black
	// primary for a selected state, as on the solid button, so the group points both at it.
	--background--brand: var(--color--primary);
	--background--brand--hover: var(--color--primary);

	gap: var(--spacing--xs);
}

// A label, then its control. Every row uses the same label column, so the Try, Check and Where
// controls start on one line. A longer translated label wraps in its column.
.row {
	display: grid;
	grid-template-columns: var(--quality-settings--label) minmax(0, 15rem);
	align-items: center;
	column-gap: var(--spacing--sm);
	min-height: var(--height--lg);
}

.select {
	width: 100%;
}

.people {
	display: flex;
	flex-direction: column;
	margin: 0;
	padding: 0;
	list-style: none;
}

.person {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--spacing--sm);
	min-height: var(--height--md);
}

.peopleFooter {
	display: flex;
	margin-inline-start: calc(-1 * var(--spacing--2xs));
}
</style>

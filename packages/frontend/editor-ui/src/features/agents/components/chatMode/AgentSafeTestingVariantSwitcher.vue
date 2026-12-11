<script setup lang="ts">
import {
	HELD_VARIANTS,
	INTRO_VARIANTS,
	SLACK_VARIANTS,
	safeTestingVariants,
	setSafeTestingVariant,
} from './safeTestingVariants';

/**
 * Local design exploration only. Not translated on purpose: it is a dev control,
 * and it shows only with `st_ui=1`.
 */
const rows = [
	{ name: 'intro', label: '1 Intro', options: INTRO_VARIANTS },
	{ name: 'held', label: '2 Held', options: HELD_VARIANTS },
	{ name: 'slack', label: '3 Slack', options: SLACK_VARIANTS },
] as const;

function onChange(name: 'intro' | 'held' | 'slack', event: Event) {
	if (event.target instanceof HTMLSelectElement)
		setSafeTestingVariant(name, event.target.value as never);
}
</script>

<template>
	<div v-if="safeTestingVariants.switcher" :class="$style.switcher">
		<label v-for="row in rows" :key="row.name" :class="$style.row">
			<span>{{ row.label }}</span>
			<select :value="safeTestingVariants[row.name]" @change="onChange(row.name, $event)">
				<option v-for="option in row.options" :key="option" :value="option">{{ option }}</option>
			</select>
		</label>
		<label :class="$style.row">
			<span>Scripted reply</span>
			<input
				type="checkbox"
				:checked="safeTestingVariants.mock"
				@change="setSafeTestingVariant('mock', ($event.target as HTMLInputElement).checked)"
			/>
		</label>
	</div>
</template>

<style module lang="scss">
.switcher {
	position: fixed;
	bottom: var(--spacing--sm);
	left: var(--spacing--3xl);
	z-index: 9999;
	display: flex;
	flex-direction: column;
	gap: var(--spacing--4xs);
	padding: var(--spacing--2xs);
	border: var(--border);
	border-radius: var(--radius--lg);
	background: var(--background--surface);
	box-shadow: var(--shadow--md);
	font-size: var(--font-size--2xs);
}

.row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--spacing--xs);
}
</style>

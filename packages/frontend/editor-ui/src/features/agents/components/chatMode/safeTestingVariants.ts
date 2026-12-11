import { reactive } from 'vue';

/**
 * Local design exploration only. Switches the safe testing chat between today's UI
 * and the explored directions with URL query params:
 *
 * - `st_intro`: `current` | `new` | `container` (the landing from Emre's sketch, with scenario starters)
 * - `st_held`: `current` | `badge` | `reply` | `card`
 * - `st_slack`: `current` | `row` | `mode` | `switch`
 * - `st_ui`: `1` shows the variant picker. It is hidden by default for user tests
 * - `st_mock`: `1` gives the test chat a scripted reply, for the demo. Off by default: the chat
 *   calls the agent's model
 *
 * Params are kept in sessionStorage once seen.
 */
export const INTRO_VARIANTS = ['current', 'new', 'container'] as const;
export const HELD_VARIANTS = ['current', 'badge', 'reply', 'card'] as const;
export const SLACK_VARIANTS = ['current', 'row', 'mode', 'switch'] as const;

export type IntroVariant = (typeof INTRO_VARIANTS)[number];
export type HeldVariant = (typeof HELD_VARIANTS)[number];
export type SlackVariant = (typeof SLACK_VARIANTS)[number];

// v2: values stored before the container and card defaults do not apply any more.
const STORAGE_KEY = 'N8N_SAFE_TESTING_EXPLORE_V2';

/** Params seen once stay for the tab, so a login redirect or in-app navigation keeps them. */
function readStored(): Record<string, string> {
	try {
		const raw = sessionStorage.getItem(STORAGE_KEY);
		return raw ? (JSON.parse(raw) as Record<string, string>) : {};
	} catch {
		return {};
	}
}

function writeStored(values: Record<string, string>) {
	try {
		sessionStorage.setItem(STORAGE_KEY, JSON.stringify(values));
	} catch {}
}

const PARAMS = ['st_intro', 'st_held', 'st_slack', 'st_mock', 'st_ui'];

function storeUrlParams(): Record<string, string> {
	const stored = readStored();
	const query = new URLSearchParams(window.location.search);
	for (const name of PARAMS) {
		const value = query.get(name);
		if (value !== null) stored[name] = value;
	}
	writeStored(stored);
	return stored;
}

const stored = storeUrlParams();

function readParam<T extends string>(name: string, allowed: readonly T[], fallback: T): T {
	return allowed.find((item) => item === stored[name]) ?? fallback;
}

export const safeTestingVariants = reactive({
	intro: readParam<IntroVariant>('st_intro', INTRO_VARIANTS, 'container'),
	held: readParam<HeldVariant>('st_held', HELD_VARIANTS, 'card'),
	slack: readParam<SlackVariant>('st_slack', SLACK_VARIANTS, 'current'),
	// GYM FAKE: only the explicit demo param turns the scripted reply on.
	mock: stored.st_mock === '1',
	switcher: stored.st_ui === '1',
});

/**
 * Reads the params again. The module can load before a login redirect lands on the
 * agent URL, so the builder view calls this when it mounts.
 */
export function syncSafeTestingVariantsFromUrl() {
	const values = storeUrlParams();
	Object.assign(safeTestingVariants, {
		intro: readParamFrom(values, 'st_intro', INTRO_VARIANTS, 'container'),
		held: readParamFrom(values, 'st_held', HELD_VARIANTS, 'card'),
		slack: readParamFrom(values, 'st_slack', SLACK_VARIANTS, 'current'),
		mock: values.st_mock === '1',
		switcher: values.st_ui === '1',
	});
}

function readParamFrom<T extends string>(
	values: Record<string, string>,
	name: string,
	allowed: readonly T[],
	fallback: T,
): T {
	return allowed.find((item) => item === values[name]) ?? fallback;
}

export function setSafeTestingVariant(
	name: 'intro' | 'held' | 'slack' | 'mock',
	value: IntroVariant | HeldVariant | SlackVariant | boolean,
) {
	Object.assign(safeTestingVariants, { [name]: value });
	const param = typeof value === 'boolean' ? (value ? '1' : '0') : value;
	writeStored({ ...readStored(), [`st_${name}`]: param });
	const url = new URL(window.location.href);
	url.searchParams.set(`st_${name}`, param);
	window.history.replaceState(window.history.state, '', url);
}

/** A simulated incoming message travels as a user message with this header line. */
const SIMULATED_PREFIX = /^\[simulated-(slack|email) ([^\]\n]*)\]\n/;

export interface SimulatedSlackMessage {
	/** Where the message arrives from. Slack when not set. */
	source?: 'slack' | 'email';
	/** The Slack channel, or the inbox an email arrives in. */
	channel: string;
	sender: string;
	text: string;
}

export const DEFAULT_SIMULATED_SLACK: SimulatedSlackMessage = {
	channel: '#support',
	sender: 'Maya Chen',
	text: "Hi! I was charged twice for my Pro plan this month (invoice INV-2291). Can someone refund the extra charge? It's a bit urgent.",
};

export function encodeSimulatedSlack(message: SimulatedSlackMessage): string {
	const source = message.source ?? 'slack';
	return `[simulated-${source} ${message.channel}|${message.sender}]\n${message.text}`;
}

export function parseSimulatedSlack(content: string): SimulatedSlackMessage | null {
	const match = SIMULATED_PREFIX.exec(content);
	if (!match) return null;
	const [channel = '', sender = ''] = match[2].split('|');
	const source = match[1] === 'email' ? 'email' : 'slack';
	return { source, channel, sender, text: content.slice(match[0].length) };
}

/**
 * The starters of the `container` landing: each one is someone asking the agent
 * something. Only roles, no names. The channel shows on the sent message, not on the chip.
 */
export interface LandingScenario {
	id: string;
	/** The chip label key. */
	labelKey:
		| 'agents.testRun.explore.landing.scenario.email'
		| 'agents.testRun.explore.landing.scenario.refund'
		| 'agents.testRun.explore.landing.scenario.slack';
	/** What the agent gets when the chip is clicked. */
	message: SimulatedSlackMessage | string;
	/** The node type of an app logo at the end of the idle chip, for example Slack. */
	appNodeType?: string;
}

export const LANDING_SCENARIOS: LandingScenario[] = [
	{
		id: 'email',
		labelKey: 'agents.testRun.explore.landing.scenario.email',
		message: {
			source: 'email',
			channel: 'Support inbox',
			sender: 'a customer',
			text: 'Hi, I was charged twice for my Pro plan this month (invoice INV-2291). Can you refund the extra charge?',
		},
	},
	{
		id: 'refund',
		labelKey: 'agents.testRun.explore.landing.scenario.refund',
		message:
			"Hi, I asked for a refund last week and I haven't seen it yet. Can you check where it is?",
	},
	{
		id: 'slack',
		labelKey: 'agents.testRun.explore.landing.scenario.slack',
		appNodeType: 'n8n-nodes-base.slack',
		message: {
			source: 'slack',
			channel: '#support',
			sender: 'a teammate',
			text: 'Can someone check why a customer was charged twice for Pro this month? Invoice INV-2291.',
		},
	},
];

export function landingScenarioPrompt(scenario: LandingScenario): string {
	return typeof scenario.message === 'string'
		? scenario.message
		: encodeSimulatedSlack(scenario.message);
}

/** Sentences in a reply that claim a send or a change happened. */
export const SENT_CLAIM_PATTERN =
	/\b(emailed|sent|posted|replied|messaged|notified|created|updated|moved|closed|assigned)\b/i;

/** The composer draft of a simulated Slack message (directions `mode` and `switch`). */
export const simulatedSlackDraft = reactive({
	active: false,
	channel: DEFAULT_SIMULATED_SLACK.channel,
	sender: DEFAULT_SIMULATED_SLACK.sender,
});
